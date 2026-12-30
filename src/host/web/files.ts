// The files of the web editor by their path: reads, writes, searches and what changed, over the tree of fileTree.ts.
import { Signal } from '../model/signal';
import { type FileData, type FileStat, FileTree, type OwnEntry, type PageFile } from './fileTree';
import { globTest } from './glob';
import { post } from './shell';
import { opened } from './store';

/** The folder of the project, the only one. */
export const ROOT = '/strdltn';
/** The tool's own files: they are beside the page. */
export const TOOL = '/extension';
export const STORAGE = '/storage';
/** Songs the user has not saved yet. They are kept between visits, and are not in the project. */
export const DRAFTS = '/drafts';
/** What an unsaved song was at first, by its name. */
export const FIRST = '/first';
/** Files the user picked for one answer. Nothing of it is kept. */
export const PICKED = '/picked';

export interface Change {
	kind: 'create' | 'change' | 'remove';
	path: string;
}

/** Tells whether a path is below `folder` and fits the glob from there. */
export function matcher(glob: string, folder = ROOT): (path: string) => boolean {
	const test = globTest(glob);
	return (path) => path.startsWith(`${folder}/`) && test(path.slice(folder.length + 1));
}

const missing = (path: string) => new Error(`${path} is not there`);
const kept = (path: string) => !path.startsWith(`${PICKED}/`);

export class Files {
	private tree = new FileTree(new Map());
	/** The address of the page's folder: the tool's own files are fetched from there. */
	private base = '';
	private readonly changes = new Signal<Change[]>();
	readonly onChange = this.changes.on;
	private readonly addresses = new Map<string, { data: FileData; url: string }>();
	private listTimer: ReturnType<typeof setTimeout> | undefined;
	/** Files that are open as songs take a write from elsewhere too. */
	onWritten: (path: string, bytes: Uint8Array) => void = () => undefined;

	open(page: ReadonlyMap<string, PageFile>, own: Map<string, OwnEntry>, base: string): void {
		this.tree = new FileTree(page, own);
		this.base = base;
	}

	facts(path: string): FileStat | undefined {
		return this.tree.stat(path);
	}

	list(folder: string): { name: string; folder: boolean }[] | undefined {
		return this.tree.list(folder);
	}

	async read(path: string): Promise<Uint8Array> {
		const file = this.tree.file(path);
		if (!file) {
			if (path.startsWith(`${TOOL}/`)) return this.download(this.address(path));
			throw missing(path);
		}
		if ('own' in file) return file.own instanceof Blob ? new Uint8Array(await file.own.arrayBuffer()) : file.own;
		if (file.page.text !== undefined) return new TextEncoder().encode(file.page.text);
		return this.download(new URL(file.page.url!, this.base).href);
	}

	async write(path: string, bytes: Uint8Array): Promise<void> {
		this.onWritten(path, bytes);
		await this.writeOnly(path, bytes);
	}

	/** The write of a song that is open: nothing to tell it. */
	async writeOnly(path: string, bytes: Uint8Array): Promise<void> {
		const known = !!this.tree.file(path);
		// A copy: the caller may use its bytes again.
		const changed = this.tree.write(path, bytes.length > 65536 ? new Blob([bytes.slice()]) : bytes.slice(), Date.now());
		await this.keep(changed, known ? 'change' : 'create');
	}

	async makeFolder(path: string): Promise<void> {
		await this.keep(this.tree.makeFolder(path), 'create');
	}

	async remove(path: string): Promise<void> {
		if (!this.tree.stat(path)) throw missing(path);
		const gone = this.tree.remove(path);
		// A folder is there because of what is in it: the one above stays, also when this was the last of it.
		const above = this.tree.makeFolder(path.slice(0, path.lastIndexOf('/')));
		await Promise.all([this.keep(gone, 'remove'), this.store(above)]);
	}

	async move(from: string, to: string, replace = false): Promise<void> {
		if (this.tree.stat(to) && !replace) throw new Error(`${to} is there already`);
		if (!this.tree.stat(from)) throw missing(from);
		const inside = (path: string) => path === from || path.startsWith(`${from}/`);
		const there = (path: string) => to + path.slice(from.length);
		for (const path of this.tree.folders().filter(inside)) await this.makeFolder(there(path));
		for (const path of this.tree.paths().filter(inside)) await this.writeOnly(there(path), await this.read(path));
		await this.remove(from);
	}

	/** Every file, by path. */
	paths(): string[] {
		return this.tree.paths();
	}

	/** The address a page loads a file from. A folder has none. */
	address(path: string): string {
		// What the build put beside the page: dist/ itself and media/.
		if (path.startsWith(`${TOOL}/`)) return new URL(path.slice(TOOL.length + 1).replace(/^dist\//, ''), this.base).href;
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
		if (!response.ok) throw new Error(`${response.status} for ${address}`);
		return new Uint8Array(await response.arrayBuffer());
	}

	private async keep(paths: string[], kind: Change['kind']): Promise<void> {
		if (!paths.length) return;
		this.changes.fire(paths.map((path) => ({ kind, path })));
		this.sendListSoon();
		await this.store(paths);
	}

	private async store(paths: string[]): Promise<void> {
		const own = paths.filter(kept);
		if (own.length) await opened.store.put('files', own.map((path) => [path, this.tree.entry(path)]));
	}

	private sendListSoon(): void {
		this.listTimer ??= setTimeout(() => {
			this.listTimer = undefined;
			this.sendList();
		}, 100);
	}

	/** The path the page knows a file by: from the project, or from the root for the help. */
	shown(path: string): string {
		return path.startsWith(`${ROOT}/`) ? path.slice(ROOT.length + 1) : path.slice(1);
	}

	/** Back from `shown`. The user's own files come first. */
	fromShown(path: string): string {
		const own = `${ROOT}/${path}`;
		return !this.tree.stat(own) && this.tree.stat(`/${path}`) ? `/${path}` : own;
	}

	/** The files of the project, for the Files view of the page. */
	sendList(): void {
		const inside = (path: string) => path.startsWith(`${ROOT}/`);
		const paths = [...this.tree.paths(), ...this.tree.folders()].filter(inside);
		const all = new Set(paths);
		for (const path of paths) for (let at = path.lastIndexOf('/'); at > ROOT.length; at = path.lastIndexOf('/', at - 1)) all.add(path.slice(0, at));
		const files = [...all].map((path) => ({ path: path.slice(ROOT.length + 1), ...this.tree.stat(path)! }));
		post({ type: 'files', files: files.map(({ path, folder, size }) => ({ path, folder, size })) });
	}

	/** The paths of the user's files. */
	ownPaths(): string[] {
		return this.tree.paths().filter((path) => path.startsWith(`${ROOT}/`) && !path.startsWith(`${ROOT}/.strdltn/`));
	}
}

export const files = new Files();
