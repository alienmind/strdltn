// The master plugins made and wired, and their commands: add one from a file, from the workspace's plugins/ folder or from
// an address; put it on the song and open its window; take it off.
import { actions, type Choice, desk, disk, type Disposable, notices, project, type Song, texts } from '#host';
import { type ChainPlugin, readChain } from '../../shared/masterChain';
import { accessOf, type InstalledPlugin } from '../../shared/plugins';
import type { Parts } from '../parts';
import { MasterPlugins } from './host';
import { PluginLibrary } from './library';
import { PluginWindows } from './windows';

type Entry = Choice & { run?: () => Promise<unknown> };

const heading = (label: string): Entry => ({ label, heading: true });

export function setupPlugins(p: Parts): Disposable[] {
	const library = new PluginLibrary(p.output);
	const windows = new PluginWindows(library, p.output);
	const commands = new PluginCommands(p, library);
	p.plugins = new MasterPlugins({ sessions: p.sessions, library, windows, output: p.output, missing: (plugin) => void commands.offer(plugin) });
	p.pluginCommands = commands;
	p.pluginLibrary = library;
	p.pluginWindows = windows;
	void library.refresh();
	return [
		library,
		windows,
		p.plugins,
		actions.register('strdltn.plugins.show', () => commands.show()),
		actions.register('strdltn.plugins.add', () => commands.add()),
	];
}

export class PluginCommands {
	constructor(
		private readonly p: Parts,
		private readonly library: PluginLibrary,
	) {}

	/** The plugins of the song in front and the installed ones; picking one opens it, and puts it on the song first. */
	async show(): Promise<void> {
		await this.library.refresh();
		const document = this.song();
		const chain = document ? readChain(document.text) : [];
		const on = (plugin: InstalledPlugin) => chain.some((entry) => entry.id === plugin.id);
		const row = (plugin: InstalledPlugin): Entry => ({ label: plugin.name, description: `${plugin.version}  ${plugin.vendor}`, detail: on(plugin) ? 'On this song: open its window' : 'Put it on the master of this song and open its window', run: () => this.use(plugin) });
		const installed = this.library.all();
		await pick('Master plugins', [
			...(chain.length ? [heading('On this song'), ...installed.filter(on).map(row)] : []),
			...(installed.some((plugin) => !on(plugin)) ? [heading('Installed'), ...installed.filter((plugin) => !on(plugin)).map(row)] : []),
			heading('More'),
			{ label: '$(add) Add a plugin...', detail: 'A WebCLAP plugin (.wasm) from a file or an address', run: () => this.add() },
			...chain.map((entry): Entry => ({ label: `$(remove) Take ${entry.name} off this song`, run: async () => document && this.p.plugins.remove(document, entry) })),
			...installed.map((plugin): Entry => ({ label: `$(trash) Uninstall ${plugin.name}`, run: () => this.library.remove(plugin.id) })),
		]);
	}

	/** Installs a plugin and offers it to the song in front. */
	async add(): Promise<void> {
		const found = await project.find('**/plugins/*.wasm', { without: '**/node_modules/**', most: 50 });
		await pick('Add a master plugin', [
			{ label: '$(folder-opened) From a file...', detail: 'A .wasm file on this computer', run: () => this.addFromDialog() },
			{ label: '$(globe) From an address...', detail: 'https://..., or http://127.0.0.1 for a plugin served on this computer', run: () => this.addFromAddress() },
			...(found.length ? [heading('In this workspace')] : []),
			...found.map((file): Entry => ({ label: project.label(file), run: () => this.install(() => this.library.addFile(file)) })),
		]);
	}

	private song(): Song | undefined {
		return this.p.sessions.front()?.document ?? texts.front?.song ?? this.p.sessions.last('editor')?.document;
	}

	private async addFromDialog(): Promise<void> {
		const [file] = await disk.ask({ title: 'Add a WebCLAP plugin', button: 'Add', endings: { 'WebCLAP plugin': ['wasm'] } });
		if (file) await this.install(() => this.library.addFile(file));
	}

	private async addFromAddress(): Promise<void> {
		const address = await notices.line({ title: 'Add a WebCLAP plugin', prompt: 'The address of its .wasm file', hint: 'https://example.com/plugin.wasm', problem: (value) => (value && !allowedAddress(value) ? 'https://..., or http://127.0.0.1:<port>/... on this computer' : undefined) });
		if (address && allowedAddress(address)) await this.install(() => this.library.addAddress(address));
	}

	/** A song asks for a plugin that is not installed: one of the catalog is a click away, another needs its file or address. */
	async offer({ id, name }: ChainPlugin): Promise<void> {
		const known = await this.p.pluginMarket.find(id);
		const without = `strdltn: this song has the master plugin "${name}", which is not installed here. The song plays without it.`;
		if (!known) {
			const add = 'Add a Plugin...';
			if ((await notices.tell(`${without} It is not in our catalog (${id}).`, add)) === add) await this.add();
			return;
		}
		const access = accessOf(known.features);
		if (access.length && awayFromComputer()) return void notices.tell(`${without} It uses ${accessText(access)}, which works in VS Code on your own computer.`);
		const install = 'Install';
		if ((await notices.tell(without, install)) === install) await this.install(() => this.p.pluginMarket.install(id));
	}

	/** Installs a plugin and offers to put it on the song in front, or to open it when the song has it already. */
	async install(get: () => Promise<InstalledPlugin>): Promise<void> {
		let plugin: InstalledPlugin;
		try {
			plugin = await notices.during({ title: 'strdltn: adding the plugin...' }, get);
		} catch (error) {
			void notices.fail(`strdltn: the plugin was not added: ${(error as Error).message}`);
			return;
		}
		const document = this.song();
		const use = document && readChain(document.text).some(({ id }) => id === plugin.id) ? 'Open Its Window' : 'Put on This Song';
		const choice = await notices.tell(`strdltn: ${plugin.name} ${plugin.version} is installed.`, ...(document ? [use] : []));
		if (choice === use) await this.use(plugin);
	}

	/** Puts it on the song in front and opens its window. */
	async use(plugin: InstalledPlugin): Promise<void> {
		const document = this.song();
		if (!document) return void notices.tell('strdltn: open a song first. A master plugin belongs to a song.');
		if (plugin.hasPage && !(await this.allowed(plugin))) return;
		await this.p.transport.engineFor(document);
		const slot = await this.p.plugins.insert(document, plugin);
		if (plugin.hasPage) await (await this.p.plugins.open(document, plugin, slot)).show();
	}

	/** A page with the camera or the screen opens in the browser with the user's word, asked once for each build of the plugin. */
	private async allowed(plugin: InstalledPlugin): Promise<boolean> {
		const access = accessOf(plugin.features);
		if (!access.length) return true;
		if (awayFromComputer()) {
			void notices.warn(`strdltn: ${plugin.name} uses ${accessText(access)}. That works only in VS Code on your own computer, not in a remote or web window.`);
			return false;
		}
		if (plugin.trusted) return true;
		const open = 'Open in the Browser';
		const detail = `Its window opens in your browser, because VS Code has neither for an extension. It needs Chrome or Edge. The browser asks you before it turns anything on.\n\nIt came from ${plugin.from}. Go on only if you trust it.`;
		if ((await notices.confirm({ text: `${plugin.name} wants to use ${accessText(access)}`, detail, warning: true }, open)) !== open) return false;
		await this.library.trust(plugin.id);
		return true;
	}
}

/** In a browser or a remote window there is no camera for a plugin. */
const awayFromComputer = (): boolean => !!desk.about.remote || desk.about.ui === 'Web';

const accessText = (access: string[]): string => access.map((name) => (name === 'camera' ? 'your camera' : 'a picture of your screen')).join(' and ');

function allowedAddress(value: string): boolean {
	if (!URL.canParse(value)) return false;
	const { protocol, hostname } = new URL(value);
	return protocol === 'https:' || (protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname));
}

async function pick(title: string, choices: Entry[]): Promise<void> {
	await (await notices.pick(choices, { title, searchDescription: true }))?.run?.();
}
