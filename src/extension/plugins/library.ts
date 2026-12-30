// The master plugins installed on this computer, for every workspace: their files in global storage, named by their
// hash, and plugins.json, which says what they are. A song names a plugin by its id only, so what it loads was put here
// by the user.
import { type Disposable, type Log, Signal } from '#host';
import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import { isPluginId } from '../../shared/masterChain';
import type { InstalledPlugin } from '../../shared/plugins';
import { inspectPlugin } from './inspect';

const MAX_BYTES = 64 * 1024 * 1024;
const FETCH_MS = 60_000;

export const pluginsFolder = (context: vscode.ExtensionContext): vscode.Uri => vscode.Uri.joinPath(context.globalStorageUri, 'plugins');

function isInstalled(value: unknown): value is InstalledPlugin {
	const plugin = value as Partial<InstalledPlugin> | null;
	return !!plugin && typeof plugin === 'object' && typeof plugin.id === 'string' && isPluginId(plugin.id) && typeof plugin.name === 'string' && /^[0-9a-f]{64}$/.test(plugin.file ?? '') && Array.isArray(plugin.features);
}

export class PluginLibrary implements Disposable {
	private plugins: InstalledPlugin[] = [];
	private readonly folder: vscode.Uri;
	private readonly changed = new Signal<void>();
	readonly onDidChange = this.changed.on;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: Log,
	) {
		this.folder = pluginsFolder(context);
	}

	all(): readonly InstalledPlugin[] {
		return this.plugins;
	}

	find(id: string): InstalledPlugin | undefined {
		return this.plugins.find((plugin) => plugin.id === id);
	}

	wasm(plugin: InstalledPlugin): vscode.Uri {
		return vscode.Uri.joinPath(this.folder, `${plugin.file}.wasm`);
	}

	page(plugin: InstalledPlugin): vscode.Uri {
		return vscode.Uri.joinPath(this.folder, `${plugin.file}.html`);
	}

	/** Reads the list again: another window of VS Code may have changed it. */
	async refresh(): Promise<void> {
		let list: unknown = [];
		try {
			list = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(this.index)));
		} catch (error) {
			// No file before the first plugin; a file that does not read is worth a line.
			if ((error as vscode.FileSystemError).code !== 'FileNotFound') this.output.line(`plugins: the list did not read: ${String(error)}`);
		}
		const next = Array.isArray(list) ? list.filter(isInstalled) : [];
		if (JSON.stringify(next) === JSON.stringify(this.plugins)) return;
		this.plugins = next;
		this.changed.fire();
	}

	/** Installs a plugin from a file of this computer, over an older build of it. */
	async addFile(file: vscode.Uri): Promise<InstalledPlugin> {
		const { size } = await vscode.workspace.fs.stat(file);
		if (size > MAX_BYTES) throw new Error(`it is larger than ${MAX_BYTES >> 20} MB`);
		return this.add(await vscode.workspace.fs.readFile(file), file.fsPath);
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

	private get index(): vscode.Uri {
		return vscode.Uri.joinPath(this.folder, 'plugins.json');
	}

	private async add(bytes: Uint8Array, from: string): Promise<InstalledPlugin> {
		if (bytes.length > MAX_BYTES) throw new Error(`it is larger than ${MAX_BYTES >> 20} MB`);
		const { descriptor, page } = await inspectPlugin(this.context.asAbsolutePath('dist/plugin-worker.cjs'), bytes);
		await this.refresh();
		const file = createHash('sha256').update(bytes).digest('hex');
		const old = this.find(descriptor.id);
		// The same build keeps what the user allowed it; another build asks again.
		const plugin: InstalledPlugin = { ...descriptor, file, hasPage: !!page, from, ...(old?.file === file && old.trusted ? { trusted: true } : {}) };
		await vscode.workspace.fs.createDirectory(this.folder);
		await vscode.workspace.fs.writeFile(this.wasm(plugin), bytes);
		if (page) await vscode.workspace.fs.writeFile(this.page(plugin), page);
		await this.write([...this.plugins.filter((other) => other.id !== plugin.id), plugin]);
		if (old && old.file !== file) await this.deleteFiles(old);
		this.output.line(`plugins: ${plugin.name} ${plugin.version} (${plugin.id}) installed, ${Math.round(bytes.length / 1024)} KB`);
		return plugin;
	}

	private async write(plugins: InstalledPlugin[]): Promise<void> {
		await vscode.workspace.fs.writeFile(this.index, new TextEncoder().encode(JSON.stringify(plugins, undefined, '\t')));
		this.plugins = plugins;
		this.changed.fire();
	}

	private async deleteFiles(plugin: InstalledPlugin): Promise<void> {
		for (const file of [this.wasm(plugin), ...(plugin.hasPage ? [this.page(plugin)] : [])]) {
			await vscode.workspace.fs.delete(file).then(undefined, (error: unknown) => this.output.line(`plugins: ${file.fsPath} was not deleted: ${String(error)}`));
		}
	}
}
