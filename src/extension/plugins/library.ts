// The master plugins installed on this computer, for every workspace: their files in global storage, named by their
// hash, and plugins.json, which says what they are. A song names a plugin by its id only, so what it loads was put here
// by the user.
import { disk, type Disposable, home, type Log, type Place, Signal } from '#host';
import { createHash } from 'node:crypto';
import { isPluginId } from '../../shared/masterChain';
import type { InstalledPlugin } from '../../shared/plugins';
import { inspectPlugin } from './inspect';

const MAX_BYTES = 64 * 1024 * 1024;
const FETCH_MS = 60_000;

export const pluginsFolder = (): Place => home.kept.at('plugins');

function isInstalled(value: unknown): value is InstalledPlugin {
	const plugin = value as Partial<InstalledPlugin> | null;
	return !!plugin && typeof plugin === 'object' && typeof plugin.id === 'string' && isPluginId(plugin.id) && typeof plugin.name === 'string' && /^[0-9a-f]{64}$/.test(plugin.file ?? '') && Array.isArray(plugin.features);
}

export class PluginLibrary implements Disposable {
	private plugins: InstalledPlugin[] = [];
	private readonly folder: Place;
	private readonly changed = new Signal<void>();
	readonly onDidChange = this.changed.on;

	constructor(
		private readonly output: Log,
	) {
		this.folder = pluginsFolder();
	}

	all(): readonly InstalledPlugin[] {
		return this.plugins;
	}

	find(id: string): InstalledPlugin | undefined {
		return this.plugins.find((plugin) => plugin.id === id);
	}

	wasm(plugin: InstalledPlugin): Place {
		return this.folder.at(`${plugin.file}.wasm`);
	}

	page(plugin: InstalledPlugin): Place {
		return this.folder.at(`${plugin.file}.html`);
	}

	/** Reads the list again: another window of VS Code may have changed it. */
	async refresh(): Promise<void> {
		let list: unknown = [];
		try {
			// No file before the first plugin.
			if (await disk.facts(this.index)) list = JSON.parse(await disk.text(this.index));
		} catch (error) {
			this.output.line(`plugins: the list did not read: ${String(error)}`);
		}
		const next = Array.isArray(list) ? list.filter(isInstalled) : [];
		if (JSON.stringify(next) === JSON.stringify(this.plugins)) return;
		this.plugins = next;
		this.changed.fire();
	}

	/** Installs a plugin from a file of this computer, over an older build of it. */
	async addFile(file: Place): Promise<InstalledPlugin> {
		const facts = await disk.facts(file);
		if (facts && facts.size > MAX_BYTES) throw new Error(`it is larger than ${MAX_BYTES >> 20} MB`);
		return this.add(await disk.read(file), file.disk);
	}

	/** Installs a plugin from an address: https, or http on this computer (a plugin's own `serve`). Any file but the one of `sha256` is refused. */
	async addAddress(address: string, sha256?: string): Promise<InstalledPlugin> {
		const response = await fetch(address, { headers: { 'User-Agent': 'strdltn (VS Code extension)' }, signal: AbortSignal.timeout(FETCH_MS) });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error(`it is larger than ${MAX_BYTES >> 20} MB`);
		const bytes = new Uint8Array(await response.arrayBuffer());
		if (sha256 && createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('the file is not the one of the catalog (its SHA-256 differs)');
		return this.add(bytes, address);
	}

	async remove(id: string): Promise<void> {
		await this.refresh();
		const plugin = this.find(id);
		if (!plugin) return;
		await this.write(this.plugins.filter((other) => other !== plugin));
		await this.deleteFiles(plugin);
	}

	/** The user allows this build of the plugin the camera or the screen. */
	async trust(id: string): Promise<void> {
		await this.write(this.plugins.map((plugin) => (plugin.id === id ? { ...plugin, trusted: true } : plugin)));
	}

	dispose(): void {
		this.changed.dispose();
	}

	private get index(): Place {
		return this.folder.at('plugins.json');
	}

	private async add(bytes: Uint8Array, from: string): Promise<InstalledPlugin> {
		if (bytes.length > MAX_BYTES) throw new Error(`it is larger than ${MAX_BYTES >> 20} MB`);
		const { descriptor, page } = await inspectPlugin(home.tool.at('dist/plugin-worker.cjs').disk, bytes);
		await this.refresh();
		const file = createHash('sha256').update(bytes).digest('hex');
		const old = this.find(descriptor.id);
		// The same build keeps what the user allowed it; another build asks again.
		const plugin: InstalledPlugin = { ...descriptor, file, hasPage: !!page, from, ...(old?.file === file && old.trusted ? { trusted: true } : {}) };
		await disk.makeFolder(this.folder);
		await disk.write(this.wasm(plugin), bytes);
		if (page) await disk.write(this.page(plugin), page);
		await this.write([...this.plugins.filter((other) => other.id !== plugin.id), plugin]);
		if (old && old.file !== file) await this.deleteFiles(old);
		this.output.line(`plugins: ${plugin.name} ${plugin.version} (${plugin.id}) installed, ${Math.round(bytes.length / 1024)} KB`);
		return plugin;
	}

	private async write(plugins: InstalledPlugin[]): Promise<void> {
		await disk.write(this.index, JSON.stringify(plugins, undefined, '\t'));
		this.plugins = plugins;
		this.changed.fire();
	}

	private async deleteFiles(plugin: InstalledPlugin): Promise<void> {
		for (const file of [this.wasm(plugin), ...(plugin.hasPage ? [this.page(plugin)] : [])]) {
			await disk.remove(file).then(undefined, (error: unknown) => this.output.line(`plugins: ${file.disk} was not deleted: ${String(error)}`));
		}
	}
}
