import { disk, type Disposable, home, type Log, type Place, project, settings, Signal } from '#host';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { firmwareFileName, firmwareIdFromUrl, type FirmwareRuntime, type HubFirmware, type InstalledFirmware } from '../shared/firmware';
import type { FirmwareInfo } from '../shared/protocol';
import { STRDLTN_EXCLUDE_GLOB } from '../shared/workspace';
import { cacheFolders, ensureStrdltnDir, listed, strdltnCacheDir } from './workspace';
import type { PageAddresses } from './pageResources';

/** The firmwares the user installed, for every project and for songs without one. */
export const installedFolder = (): Place => home.kept.at('firmware', 'installed');

/** A firmware id as the SDK allows it: letters, digits, `-`, `_`, `.`. Mini-notation keeps all of them in `vibefm1:<id>`. */
const ID = /^[A-Za-z0-9._-]+$/;

/**
 * Lists the VIBE FM firmwares in a folder of the workspace. Two layouts, because people get them two ways:
 * - `<id>.wasm`, with `<id>.json` beside it, as the SDK's `firmwares/` folder has them.
 * - `<id>/<anything>.wasm` with `firmware.json`, an unzipped package from thefirmwarehub.com.
 * The json gives the name, author, version and license. Without one the id is the name.
 *
 * Like the samples, files are served by `address`, so this works in Codespaces too.
 */
export async function scanFirmware(folder: Place, page: PageAddresses): Promise<FirmwareInfo[]> {
	return (await listFolder(folder)).map(({ id, meta, file, runtime }) => info(id, meta, page.address(file), runtime));
}

type Found = { id: string; meta: Record<string, unknown>; file: Place; runtime: FirmwareRuntime };

/** The firmwares of one folder, `.wasm` (VIBE FM) and `.fwsc` (real FM-1 hardware packages), in both layouts. */
async function listFolder(folder: Place): Promise<Found[]> {
	const list: Found[] = [];
	const entries = await listed(folder);
	const names = new Set(entries.map((entry) => entry.name));
	for (const { name, folder: isFolder } of entries) {
		const uri = folder.at(name);
		if (!isFolder && (name.endsWith('.wasm') || /\.fwsc$/i.test(name))) {
			const isFwsc = /\.fwsc$/i.test(name);
			const id = name.slice(0, -5);
			if (!ID.test(id)) continue;
			const meta = names.has(`${id}.json`) ? await readJson(folder.at(`${id}.json`)) : {};
			list.push({ id, meta, file: uri, runtime: isFwsc ? 'fwsc' : 'vibe' });
		} else if (isFolder && ID.test(name)) {
			const files = (await listed(uri)).map((entry) => entry.name);
			const wasm = files.find((file) => file.endsWith('.wasm') && !file.endsWith('.aot.wasm'));
			const fwsc = !wasm ? files.find((file) => /\.fwsc$/i.test(file)) : undefined;
			const picked = wasm ?? fwsc;
			if (!picked) continue;
			const meta = files.includes('firmware.json') ? await readJson(uri.at('firmware.json')) : {};
			list.push({ id: name, meta, file: uri.at(picked), runtime: fwsc ? 'fwsc' : 'vibe' });
		}
	}
	return list;
}

async function readJson(uri: Place): Promise<Record<string, unknown>> {
	try {
		return JSON.parse(await disk.text(uri));
	} catch {
		return {};
	}
}

function info(id: string, meta: Record<string, unknown>, url: string, runtime: FirmwareRuntime): FirmwareInfo {
	const text = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : undefined);
	return {
		id: id.toLowerCase(),
		name: text('name') ?? id,
		author: text('author'),
		version: text('version'),
		license: text('license'),
		description: text('description'),
		runtime,
		url,
	};
}

/** Never firmware folders: packages and git's own folder. The cache is read on its own, below. */
const EXCLUDE = STRDLTN_EXCLUDE_GLOB;

const folderSetting = () => settings.get<string>('strdltn.firmwareFolder', 'firmware');

/**
 * The firmwares the Library lists under Installed: every `firmware/` folder of the workspace (the setting
 * `strdltn.firmwareFolder`), and the copies in `.strdltn/cache/firmware/` of each workspace folder. The cache is
 * read with readDirectory, not findFiles: its `.gitignore` says `*`, and a search may skip ignored files.
 * A song plays a folder firmware only from the folder nearest to it (`Session.firmwareFolder`); the Library shows all.
 */
export class FirmwareLibrary implements Disposable {
	private list: InstalledFirmware[] = [];
	private readonly changed = new Signal<InstalledFirmware[]>();
	readonly onDidChange = this.changed.on;
	private readonly disposables: Disposable[] = [];
	private timer?: ReturnType<typeof setTimeout>;
	/** Where each id's file is, for the screen preview. A folder firmware first, as in the engine. */
	private files = new Map<string, Place>();

	constructor(cache: FirmwareCache) {
		const watch = (glob: string) => {
			const watcher = project.watch(glob);
			watcher.onCreate(() => this.soon());
			watcher.onRemove(() => this.soon());
			watcher.onChange(() => this.soon());
			this.disposables.push(watcher);
		};
		watch(`**/${folderSetting()}/**`);
		watch('**/.strdltn/cache/firmware/**');
		this.disposables.push(
			cache.onDidChange(() => this.soon()),
			project.onFolders(() => this.soon()),
			settings.onChange((touches) => {
				if (touches('strdltn.firmwareFolder')) this.soon();
			}),
		);
	}

	all(): InstalledFirmware[] {
		return this.list;
	}

	/** The file of an installed firmware: its `.wasm`, or the package `.zip` it came in. */
	file(id: string): Place | undefined {
		return this.files.get(id);
	}

	/**
	 * Installs a firmware of the hub for the user: `<installedFolder>/<id>/<id>.wasm` with a `firmware.json` of the hub's
	 * fields, the layout of an unzipped package. From there every song finds it, with no `firmware()` line.
	 */
	async install(fw: HubFirmware, bytes: Uint8Array, refresh = true): Promise<Place> {
		if (fw.sha256) {
			const actual = createHash('sha256').update(bytes).digest('hex');
			if (actual.toLowerCase() !== fw.sha256.toLowerCase()) {
				throw new Error(`SHA-256 mismatch for ${fw.name}`);
			}
		}
		const folder = installedFolder().at(fw.id);
		await disk.makeFolder(folder);
		const ext = fw.runtime === 'fwsc' ? 'fwsc' : 'wasm';
		await disk.write(folder.at(`${fw.id}.${ext}`), bytes);
		const meta = {
			name: fw.name,
			version: fw.version,
			author: fw.author,
			license: fw.license,
			description: fw.description,
			runtime: fw.runtime ?? 'vibe',
			editor: fw.editor,
			source: fw.url,
			cheat: fw.cheat,
		};
		await disk.write(folder.at('firmware.json'), `${JSON.stringify(meta, null, '\t')}\n`);
		if (refresh) await this.refresh();
		return folder;
	}

	/** Takes an installed firmware away. One in a folder of a project is the user's own file, and stays. */
	async uninstall(id: string): Promise<boolean> {
		const folder = installedFolder().at(id);
		if (!ID.test(id) || !(await disk.facts(folder))) return false;
		await disk.remove(folder);
		await this.refresh();
		return true;
	}

	/** Puts an installed firmware into the project too, so that git and other people get it with the songs. */
	async copyToProject(id: string): Promise<Place | undefined> {
		const root = project.folders[0]?.place;
		const from = installedFolder().at(id);
		if (!root || !ID.test(id)) return undefined;
		const to = root.at(folderSetting(), id);
		for (const { name, folder } of await listed(from)) if (!folder) await disk.write(to.at(name), await disk.read(from.at(name)));
		await this.refresh();
		return to;
	}

	/** What changes when an installed firmware's file does: for the key of its picture. */
	async stamp(id: string): Promise<string | undefined> {
		const file = this.files.get(id);
		if (!file) return undefined;
		const facts = await disk.facts(file);
		return facts && `${file.key}|${facts.written}|${facts.size}`;
	}

	/** A change comes as a burst of file events: one scan after the last. */
	private soon(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.refresh(), 300);
	}

	async refresh(): Promise<void> {
		const name = folderSetting();
		const several = project.folders.length > 1;
		const relative = (uri: Place) => project.label(uri, several);
		const list: InstalledFirmware[] = [];
		const files = new Map<string, Place>();
		const keep = (fw: InstalledFirmware, file: Place) => {
			list.push(fw);
			if (!files.has(fw.id)) files.set(fw.id, file);
		};
		// Every folder of that name with a .wasm or .fwsc in it or one level down: the two layouts of listFolder.
		const folders = new Map<string, Place>();
		for (const uri of await project.find(`**/${name}/**/*.{wasm,fwsc}`, { without: EXCLUDE })) {
			const parts = uri.path.split('/');
			const at = parts.lastIndexOf(name);
			if (at < 0 || parts.length - at > 3) continue;
			const folder = uri.at(...parts.slice(at + 1).map(() => '..'));
			folders.set(folder.key, folder);
		}
		for (const folder of [...folders.values()].sort((a, b) => a.path.localeCompare(b.path))) {
			for (const { id, meta, file, runtime } of await listFolder(folder)) {
				keep({ ...describe(id.toLowerCase(), meta), runtime, from: 'folder', path: relative(file) }, file);
			}
		}
		for (const { id, meta, file, runtime } of await listFolder(installedFolder())) {
			keep({ ...describe(id.toLowerCase(), meta), runtime, from: 'user', path: file.name }, file);
		}
		for (const workspace of cacheFolders()) {
			const root = strdltnCacheDir(workspace, 'firmware');
			for (const { name: hash, folder: isFolder } of await listed(root)) {
				if (!isFolder) continue;
				const folder = root.at(hash);
				// `.complete` is written last and names the address: a folder without it is a download that broke off.
				const url = await readText(folder.at('.complete')).then(
					(text) => (text.split('\n')[0] ?? '').trim(),
					() => '',
				);
				const id = firmwareIdFromUrl(url);
				if (!/^https?:\/\//.test(url) || !ID.test(id)) continue;
				const file = folder.at(firmwareFileName(url));
				keep({ ...describe(id, await packageMeta(file)), from: 'cache', path: relative(file), url }, file);
			}
		}
		this.list = list;
		this.files = files;
		this.changed.fire(list);
	}

	dispose(): void {
		clearTimeout(this.timer);
		this.disposables.forEach((d) => d.dispose());
		this.changed.dispose();
	}
}

async function readText(uri: Place): Promise<string> {
	return await disk.text(uri);
}

/** The `firmware.json` inside a package `.zip` from the hub. A bare `.wasm` has none. */
async function packageMeta(file: Place): Promise<Record<string, unknown>> {
	if (!file.path.endsWith('.zip')) return {};
	try {
		const files = unzipSync(await disk.read(file), { filter: (f) => f.name.split('/').pop() === 'firmware.json' });
		const json = Object.values(files)[0];
		return json ? JSON.parse(new TextDecoder().decode(json)) : {};
	} catch {
		return {};
	}
}

/** Name, author, version, license and description from a firmware's json. Without a name, the id in capitals, as the Devices view writes it. */
function describe(id: string, meta: Record<string, unknown>): Omit<InstalledFirmware, 'from' | 'path'> {
	const text = (key: string) => {
		const value = meta[key];
		return typeof value === 'string' && value.trim() ? value.trim() : undefined;
	};
	return {
		id,
		name: text('name') ?? id.toUpperCase(),
		author: text('author'),
		version: text('version'),
		license: text('license'),
		description: text('description'),
		editor: text('editor'),
	};
}


/**
 * Keeps a copy of the firmwares that songs load from an address (`firmware('https://...')`), in
 * `.strdltn/cache/firmware/<hash of the address>/` of the workspace folder, beside the sample packs. The host
 * downloads with Node, so a server without CORS headers works too, and a cached firmware plays offline.
 * The file is kept as it came, a `.wasm` or a package `.zip`: the webview tells them apart by their first bytes.
 */
export class FirmwareCache {
	private readonly running = new Map<string, Promise<void>>();
	private readonly changed = new Signal<void>();
	/** Fires when a firmware finished downloading. */
	readonly onDidChange = this.changed.on;

	constructor(private readonly output: Log) {}

	/** `<workspace>/.strdltn/cache/firmware/<16 hex digits of the address' SHA-256>/`. */
	private static folderOf(url: string, workspaceFolder: Place): Place {
		const hash = createHash('sha256').update(url).digest('hex').slice(0, 16);
		return strdltnCacheDir(workspaceFolder, 'firmware', hash);
	}

	/** The webview URL of the cached copy, or undefined while there is none. */
	async cached(url: string, workspaceFolder: Place, page: PageAddresses): Promise<string | undefined> {
		const file = FirmwareCache.folderOf(url, workspaceFolder).at(firmwareFileName(url));
		return (await disk.facts(file.at('..', '.complete'))) && page.address(file);
	}

	/** Downloads a firmware unless it is cached or on its way. Never throws: the webview still fetches it itself. */
	ensure(url: string, workspaceFolder: Place): Promise<void> {
		const folder = FirmwareCache.folderOf(url, workspaceFolder);
		const key = folder.key;
		let run = this.running.get(key);
		if (!run) {
			run = this.download(url, workspaceFolder, folder)
				.catch((error: Error) => this.output.line(`[firmware] ${url}: not cached (${error.message})`))
				.finally(() => this.running.delete(key));
			this.running.set(key, run);
		}
		return run;
	}

	private async download(url: string, workspaceFolder: Place, folder: Place): Promise<void> {
		const done = folder.at('.complete');
		if (await disk.facts(done)) return;
		const response = await fetch(url);
		if (!response.ok) throw new Error(`${response.status} for ${url}`);
		const bytes = new Uint8Array(await response.arrayBuffer());
		await ensureStrdltnDir(workspaceFolder, 'cache');
		await disk.write(folder.at(firmwareFileName(url)), bytes);
		// Written last: cached() only trusts a folder that has it. It also says where the file came from.
		await disk.write(done, `${url}\n`);
		this.output.line(`[firmware] ${url}: cached, ${Math.round(bytes.length / 1024)} KB`);
		this.changed.fire();
	}
}
