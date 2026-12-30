// `workspace.fs`, the searches and the watchers over the files of the web editor (fileTree.ts).
import { Disposable, type Event, EventEmitter } from './basics';
import { type FileData, FileTree, type OwnEntry, type PageFile } from './fileTree';
import { globTest } from './glob';
import { post } from './shell';
import { opened } from './store';
import { PageUri, Uri } from './uri';

/** The folder of the project, the only workspace folder. */
export const ROOT = '/strdltn';
/** Where the extension finds its own files: they are beside the page. */
export const EXTENSION = '/extension';
export const STORAGE = '/storage';
/** Files the user picked for one answer. Nothing of it is kept. */
export const PICKED = '/picked';
/** A file written here goes to the user's downloads. */
export const DOWNLOAD_SCHEME = 'download';

export enum FileType {
	Unknown = 0,
	File = 1,
	Directory = 2,
	SymbolicLink = 64,
}

export class FileSystemError extends Error {
	constructor(
		message: string,
		readonly code = 'Unknown',
	) {
		super(message);
	}

	static FileNotFound(uri: Uri): FileSystemError {
		return new FileSystemError(`${uri.path} is not there`, 'FileNotFound');
	}

	static FileExists(uri: Uri): FileSystemError {
		return new FileSystemError(`${uri.path} is there already`, 'FileExists');
	}
}

type Change = { kind: 'create' | 'change' | 'delete'; path: string };

export class RelativePattern {
	readonly baseUri: Uri;

	constructor(
		base: Uri | { uri: Uri },
		readonly pattern: string,
	) {
		this.baseUri = base instanceof Uri ? base : base.uri;
	}
}

type Glob = string | RelativePattern;

function matcher(glob: Glob): (path: string) => boolean {
	const base = `${typeof glob === 'string' ? ROOT : glob.baseUri.path}/`;
	const test = globTest(typeof glob === 'string' ? glob : glob.pattern);
	return (path) => path.startsWith(base) && test(path.slice(base.length));
}

const kept = (path: string) => !path.startsWith(`${PICKED}/`);

export class Files {
	private tree = new FileTree(new Map());
	/** The address of the page's folder: the extension's own files are fetched from there. */
	private base = '';
	private readonly changes = new EventEmitter<Change[]>();
	private readonly addresses = new Map<string, { data: FileData; url: string }>();
	private listTimer: ReturnType<typeof setTimeout> | undefined;
	/** Files that are open as documents take a write from elsewhere too. */
	onWritten: (path: string, bytes: Uint8Array) => void = () => undefined;

	open(page: ReadonlyMap<string, PageFile>, own: Map<string, OwnEntry>, base: string): void {
		this.tree = new FileTree(page, own);
		this.base = base;
	}

	async stat(uri: Uri): Promise<{ type: FileType; size: number; mtime: number; ctime: number }> {
		const stat = this.tree.stat(uri.path);
		if (!stat) throw FileSystemError.FileNotFound(uri);
		return { type: stat.folder ? FileType.Directory : FileType.File, size: stat.size, mtime: stat.mtime, ctime: stat.mtime };
	}

	async readDirectory(uri: Uri): Promise<[string, FileType][]> {
		const list = this.tree.list(uri.path);
		if (!list) throw FileSystemError.FileNotFound(uri);
		return list.map(({ name, folder }) => [name, folder ? FileType.Directory : FileType.File]);
	}

	async readFile(uri: Uri): Promise<Uint8Array> {
		const file = this.tree.file(uri.path);
		if (!file) {
			if (uri.path.startsWith(`${EXTENSION}/`)) return this.download(this.address(uri));
			throw FileSystemError.FileNotFound(uri);
		}
		if ('own' in file) return file.own instanceof Blob ? new Uint8Array(await file.own.arrayBuffer()) : file.own;
		if (file.page.text !== undefined) return new TextEncoder().encode(file.page.text);
		return this.download(new URL(file.page.url!, this.base).href);
	}

	async writeFile(uri: Uri, bytes: Uint8Array): Promise<void> {
		if (uri.scheme === DOWNLOAD_SCHEME) return post({ type: 'download', name: uri.path.slice(1), data: new Blob([bytes.slice()]) });
		this.onWritten(uri.path, bytes);
		await this.writeOnly(uri, bytes);
	}

	/** The write of a document that is open: nothing to tell it. */
	async writeOnly(uri: Uri, bytes: Uint8Array): Promise<void> {
		const known = !!this.tree.file(uri.path);
		// A copy: the caller may use its bytes again.
		const changed = this.tree.write(uri.path, bytes.length > 65536 ? new Blob([bytes.slice()]) : bytes.slice(), Date.now());
		await this.keep(changed, known ? 'change' : 'create');
	}

	async createDirectory(uri: Uri): Promise<void> {
		await this.keep(this.tree.makeFolder(uri.path), 'create');
	}

	async delete(uri: Uri, _options?: unknown): Promise<void> {
		if (!this.tree.stat(uri.path)) throw FileSystemError.FileNotFound(uri);
		await this.keep(this.tree.remove(uri.path), 'delete');
	}

	async rename(from: Uri, to: Uri, options?: { overwrite?: boolean }): Promise<void> {
		if (this.tree.stat(to.path) && !options?.overwrite) throw FileSystemError.FileExists(to);
		const inside = this.tree.paths().filter((path) => path === from.path || path.startsWith(`${from.path}/`));
		if (!inside.length && !this.tree.stat(from.path)) throw FileSystemError.FileNotFound(from);
		for (const path of inside) await this.writeOnly(Uri.file(to.path + path.slice(from.path.length)), await this.readFile(Uri.file(path)));
		if (!inside.length) await this.createDirectory(to);
		await this.delete(from);
	}

	async copy(from: Uri, to: Uri): Promise<void> {
		await this.writeFile(to, await this.readFile(from));
	}

	/** Gives a file of the page its first content back. */
	async restore(uri: Uri): Promise<void> {
		const changed = this.tree.restore(uri.path);
		if (changed.length) this.onWritten(uri.path, await this.readFile(uri));
		await this.keep(changed, 'change');
	}

	async find(include: Glob, exclude?: Glob | null, max = Infinity): Promise<Uri[]> {
		const [wanted, out] = [matcher(include), exclude ? matcher(exclude) : () => false];
		const found: Uri[] = [];
		for (const path of this.tree.paths()) {
			if (found.length >= max) break;
			if (wanted(path) && !out(path)) found.push(Uri.file(path));
		}
		return found;
	}

	watch(glob: Glob, noCreate = false, noChange = false, noDelete = false) {
		const test = matcher(glob);
		const emitters = { create: new EventEmitter<Uri>(), change: new EventEmitter<Uri>(), delete: new EventEmitter<Uri>() };
		const skip = { create: noCreate, change: noChange, delete: noDelete };
		const listening = this.changes.event((changes) => {
			for (const { kind, path } of changes) if (!skip[kind] && test(path)) emitters[kind].fire(Uri.file(path));
		});
		return {
			onDidCreate: emitters.create.event as Event<Uri>,
			onDidChange: emitters.change.event as Event<Uri>,
			onDidDelete: emitters.delete.event as Event<Uri>,
			dispose: () => listening.dispose(),
		};
	}

	/** The address a page loads a file from. A folder has none. */
	webUri(uri: Uri): Uri {
		return uri.scheme === 'file' ? new PageUri(this.address(uri)) : uri;
	}

	private address(uri: Uri): string {
		const { path } = uri;
		// dist/ and media/ of the extension: what the build put beside the page.
		if (path.startsWith(`${EXTENSION}/`)) return new URL(path.slice(EXTENSION.length + 1).replace(/^dist\//, ''), this.base).href;
		const file = this.tree.file(path);
		if (!file) return `${this.base}no-such-file${encodeURI(path)}`;
		if ('page' in file && file.page.url) return new URL(file.page.url, this.base).href;
		const data = 'own' in file ? file.own : new Blob([file.page.text ?? '']);
		const known = this.addresses.get(path);
		if (known && 'own' in file && known.data === data) return known.url;
		if (known) URL.revokeObjectURL(known.url);
		const type = path.endsWith('.svg') ? 'image/svg+xml' : '';
		const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
		this.addresses.set(path, { data, url });
		return url;
	}

	private async download(address: string): Promise<Uint8Array> {
		const response = await fetch(address);
		if (!response.ok) throw new FileSystemError(`${response.status} for ${address}`, 'Unavailable');
		return new Uint8Array(await response.arrayBuffer());
	}

	private async keep(paths: string[], kind: Change['kind']): Promise<void> {
		if (!paths.length) return;
		this.changes.fire(paths.map((path) => ({ kind, path })));
		this.sendListSoon();
		const own = paths.filter(kept);
		if (own.length) await opened.store.put('files', own.map((path) => [path, this.tree.entry(path)]));
	}

	private sendListSoon(): void {
		this.listTimer ??= setTimeout(() => {
			this.listTimer = undefined;
			this.sendList();
		}, 100);
	}

	/** The files of the project, for the Files view of the page. */
	sendList(): void {
		const inside = (path: string) => path.startsWith(`${ROOT}/`);
		const paths = [...this.tree.paths(), ...this.tree.folders()].filter(inside);
		const all = new Set(paths);
		for (const path of paths) for (let at = path.lastIndexOf('/'); at > ROOT.length; at = path.lastIndexOf('/', at - 1)) all.add(path.slice(0, at));
		const files = [...all].map((path) => ({ path: path.slice(ROOT.length + 1), ...this.tree.stat(path)! }));
		post({ type: 'files', files: files.map(({ path, folder, size, own, page }) => ({ path, folder, size, own, page })) });
	}

	/** The paths of the files the user made or changed in the project. */
	ownPaths(): string[] {
		return this.tree.paths().filter((path) => path.startsWith(`${ROOT}/`) && !path.startsWith(`${ROOT}/.strdltn/`) && this.tree.stat(path)?.own);
	}
}

export const files = new Files();
export const nothing = new Disposable(() => undefined);
