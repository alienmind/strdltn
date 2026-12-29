// The master plugins made and wired, and their commands: add one from a file, from the workspace's plugins/ folder or from
// an address; put it on the song and open its window; take it off.
import * as vscode from 'vscode';
import { readChain } from '../../shared/masterChain';
import { accessOf, type InstalledPlugin } from '../../shared/plugins';
import type { Parts } from '../parts';
import { isStrudel } from '../songSessions';
import { MasterPlugins } from './host';
import { PluginLibrary } from './library';
import { PluginWindows } from './windows';

type Choice = vscode.QuickPickItem & { run?: () => Promise<unknown> };

const heading = (label: string): Choice => ({ label, kind: vscode.QuickPickItemKind.Separator });

export function setupPlugins(p: Parts): vscode.Disposable[] {
	const library = new PluginLibrary(p.context, p.output);
	const windows = new PluginWindows(p.context, library, p.output);
	p.plugins = new MasterPlugins({ sessions: p.sessions, library, windows, output: p.output });
	const commands = new PluginCommands(p, library);
	p.pluginCommands = commands;
	p.pluginLibrary = library;
	p.pluginWindows = windows;
	void library.refresh();
	return [
		library,
		windows,
		p.plugins,
		vscode.commands.registerCommand('strdltn.plugins.show', () => commands.show()),
		vscode.commands.registerCommand('strdltn.plugins.add', () => commands.add()),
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
		const chain = document ? readChain(document.getText()) : [];
		const on = (plugin: InstalledPlugin) => chain.some((entry) => entry.id === plugin.id);
		const row = (plugin: InstalledPlugin): Choice => ({ label: plugin.name, description: `${plugin.version}  ${plugin.vendor}`, detail: on(plugin) ? 'On this song: open its window' : 'Put it on the master of this song and open its window', run: () => this.use(plugin) });
		const installed = this.library.all();
		await pick('Master plugins', [
			...(chain.length ? [heading('On this song'), ...installed.filter(on).map(row)] : []),
			...(installed.some((plugin) => !on(plugin)) ? [heading('Installed'), ...installed.filter((plugin) => !on(plugin)).map(row)] : []),
			heading('More'),
			{ label: '$(add) Add a plugin...', detail: 'A WebCLAP plugin (.wasm) from a file or an address', run: () => this.add() },
			...chain.map((entry): Choice => ({ label: `$(remove) Take ${entry.name} off this song`, run: async () => document && this.p.plugins.remove(document, entry) })),
			...installed.map((plugin): Choice => ({ label: `$(trash) Uninstall ${plugin.name}`, run: () => this.library.remove(plugin.id) })),
		]);
	}

	/** Installs a plugin and offers it to the song in front. */
	async add(): Promise<void> {
		const found = await vscode.workspace.findFiles('**/plugins/*.wasm', '**/node_modules/**', 50);
		await pick('Add a master plugin', [
			{ label: '$(folder-opened) From a file...', detail: 'A .wasm file on this computer', run: () => this.addFromDialog() },
			{ label: '$(globe) From an address...', detail: 'https://..., or http://127.0.0.1 for a plugin served on this computer', run: () => this.addFromAddress() },
			...(found.length ? [heading('In this workspace')] : []),
			...found.map((file): Choice => ({ label: vscode.workspace.asRelativePath(file), run: () => this.install(() => this.library.addFile(file)) })),
		]);
	}

	private song(): vscode.TextDocument | undefined {
		const native = vscode.window.activeTextEditor;
		return this.p.sessions.front()?.document ?? (isStrudel(native) ? native.document : undefined) ?? this.p.sessions.last('editor')?.document;
	}

	private async addFromDialog(): Promise<void> {
		const [file] = (await vscode.window.showOpenDialog({ title: 'Add a WebCLAP plugin', openLabel: 'Add', filters: { 'WebCLAP plugin': ['wasm'] } })) ?? [];
		if (file) await this.install(() => this.library.addFile(file));
	}

	private async addFromAddress(): Promise<void> {
		const address = await vscode.window.showInputBox({ title: 'Add a WebCLAP plugin', prompt: 'The address of its .wasm file', placeHolder: 'https://example.com/plugin.wasm', validateInput: (value) => (value && !allowedAddress(value) ? 'https://..., or http://127.0.0.1:<port>/... on this computer' : undefined) });
		if (address && allowedAddress(address)) await this.install(() => this.library.addAddress(address));
	}

	/** Installs a plugin and offers to put it on the song in front. */
	async install(get: () => Promise<InstalledPlugin>): Promise<void> {
		let plugin: InstalledPlugin;
		try {
			plugin = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'strdltn: adding the plugin...' }, get);
		} catch (error) {
			void vscode.window.showErrorMessage(`strdltn: the plugin was not added: ${(error as Error).message}`);
			return;
		}
		const use = 'Put on This Song';
		const choice = await vscode.window.showInformationMessage(`strdltn: ${plugin.name} ${plugin.version} is installed.`, ...(this.song() ? [use] : []));
		if (choice === use) await this.use(plugin);
	}

	/** Puts it on the song in front and opens its window. */
	async use(plugin: InstalledPlugin): Promise<void> {
		const document = this.song();
		if (!document) return void vscode.window.showInformationMessage('strdltn: open a song first. A master plugin belongs to a song.');
		if (plugin.hasPage && !(await this.allowed(plugin))) return;
		await this.p.transport.engineFor(document);
		const slot = await this.p.plugins.insert(document, plugin);
		if (plugin.hasPage) await (await this.p.plugins.open(document, plugin, slot)).show();
	}

	/** A page with the camera or the screen opens in the browser with the user's word, asked once for each build of the plugin. */
	private async allowed(plugin: InstalledPlugin): Promise<boolean> {
		const access = accessOf(plugin.features);
		if (!access.length) return true;
		if (vscode.env.remoteName || vscode.env.uiKind === vscode.UIKind.Web) {
			void vscode.window.showWarningMessage(`strdltn: ${plugin.name} uses ${accessText(access)}. That works only in VS Code on your own computer, not in a remote or web window.`);
			return false;
		}
		if (plugin.trusted) return true;
		const open = 'Open in the Browser';
		const detail = `Its window opens in your browser, because VS Code has neither for an extension. It needs Chrome or Edge. The browser asks you before it turns anything on.\n\nIt came from ${plugin.from}. Go on only if you trust it.`;
		if ((await vscode.window.showWarningMessage(`${plugin.name} wants to use ${accessText(access)}`, { modal: true, detail }, open)) !== open) return false;
		await this.library.trust(plugin.id);
		return true;
	}
}

const accessText = (access: string[]): string => access.map((name) => (name === 'camera' ? 'your camera' : 'a picture of your screen')).join(' and ');

function allowedAddress(value: string): boolean {
	if (!URL.canParse(value)) return false;
	const { protocol, hostname } = new URL(value);
	return protocol === 'https:' || (protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname));
}

async function pick(title: string, choices: Choice[]): Promise<void> {
	await (await vscode.window.showQuickPick(choices, { title, matchOnDescription: true }))?.run?.();
}
