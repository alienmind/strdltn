// The files of the web editor: the ones that came with the page, which are only read, and over them the user's own. A
// deleted file of the page leaves a mark, so it stays away after a reload. Folders are what the paths say, plus the
// empty ones somebody made.
export type FileData = Uint8Array | Blob;

/** A file of the page: its text, or the address of a file that is not text. */
export interface PageFile {
	text?: string;
	url?: string;
	size: number;
}

/** What is kept of a path: a file, an empty folder, or the mark of a deleted file. */
export type OwnEntry = { data: FileData; mtime: number } | { folder: true } | { gone: true };

export interface FileStat {
	folder: boolean;
	size: number;
	mtime: number;
	/** The user made or changed it. */
	own: boolean;
	/** It came with the page, whether it was changed since or not. */
	page: boolean;
}

const isFile = (entry: OwnEntry | undefined): entry is { data: FileData; mtime: number } => !!entry && 'data' in entry;
const isGone = (entry: OwnEntry | undefined): boolean => !!entry && 'gone' in entry;
const sizeOf = (data: FileData): number => (data instanceof Blob ? data.size : data.byteLength);

export class FileTree {
	private readonly page: ReadonlyMap<string, PageFile>;
	private readonly own: Map<string, OwnEntry>;

	constructor(page: ReadonlyMap<string, PageFile>, own: Iterable<[string, OwnEntry]> = []) {
		this.page = page;
		this.own = new Map(own);
	}

	file(path: string): { own: FileData } | { page: PageFile } | undefined {
		const entry = this.own.get(path);
		if (isFile(entry)) return { own: entry.data };
		if (isGone(entry)) return undefined;
		const page = this.page.get(path);
		return page && { page };
	}

	stat(path: string): FileStat | undefined {
		const entry = this.own.get(path);
		if (isFile(entry)) return { folder: false, size: sizeOf(entry.data), mtime: entry.mtime, own: true, page: this.page.has(path) };
		const page = isGone(entry) ? undefined : this.page.get(path);
		if (page) return { folder: false, size: page.size, mtime: 0, own: false, page: true };
		return this.isFolder(path) ? { folder: true, size: 0, mtime: 0, own: false, page: false } : undefined;
	}

	/** Every file, by path. */
	paths(): string[] {
		const all = new Set<string>();
		for (const path of this.page.keys()) if (!isGone(this.own.get(path))) all.add(path);
		for (const [path, entry] of this.own) if (isFile(entry)) all.add(path);
		return [...all].sort();
	}

	/** The empty folders somebody made. */
	folders(): string[] {
		return [...this.own].filter(([, entry]) => 'folder' in entry).map(([path]) => path);
	}

	/** The names in a folder; undefined when there is no such folder. */
	list(folder: string): { name: string; folder: boolean }[] | undefined {
		const start = folder === '/' ? '/' : `${folder}/`;
		const names = new Map<string, boolean>();
		const add = (path: string, isFolder: boolean) => {
			if (!path.startsWith(start) || path === start) return;
			const [name = '', ...rest] = path.slice(start.length).split('/');
			names.set(name, isFolder || rest.length > 0 || !!names.get(name));
		};
		for (const path of this.paths()) add(path, false);
		for (const path of this.folders()) add(path, true);
		if (!names.size && !this.isFolder(folder)) return undefined;
		return [...names].map(([name, isFolder]) => ({ name, folder: isFolder }));
	}

	/** The entries that changed, to be kept. */
	write(path: string, data: FileData, mtime: number): string[] {
		this.own.set(path, { data, mtime });
		return [path];
	}

	makeFolder(path: string): string[] {
		if (this.isFolder(path)) return [];
		this.own.set(path, { folder: true });
		return [path];
	}

	/** Removes a file, or a folder with all that is in it. */
	remove(path: string): string[] {
		const below = `${path}/`;
		const hit = [...new Set([...this.paths(), ...this.folders()])].filter((one) => one === path || one.startsWith(below));
		for (const one of hit) {
			if (this.page.has(one)) this.own.set(one, { gone: true });
			else this.own.delete(one);
		}
		return hit;
	}

	/** Forgets what the user did to a file of the page. */
	restore(path: string): string[] {
		return this.page.has(path) && this.own.delete(path) ? [path] : [];
	}

	/** What is kept of a path now; undefined when nothing is. */
	entry(path: string): OwnEntry | undefined {
		return this.own.get(path);
	}

	private isFolder(path: string): boolean {
		if (path === '/' || path === '') return true;
		const entry = this.own.get(path);
		if (entry && 'folder' in entry) return true;
		const below = `${path}/`;
		for (const one of this.page.keys()) if (one.startsWith(below) && !isGone(this.own.get(one))) return true;
		for (const [one, kept] of this.own) if (one.startsWith(below) && !isGone(kept)) return true;
		return false;
	}
}
