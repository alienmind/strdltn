// Files the user gives to a page: a folder or files picked, or dropped. Each is read when its turn comes, and a zip stands
// for the files in it, so a pack of gigabytes is never in the memory as a whole.
import { type GivenFile, packName, withoutTopFolder } from '../shared/packImport.ts';
import { blobBytes, readZipEntry, zipEntries } from '../shared/zipEntries.ts';
import { el } from './dom.ts';

export interface SourceFile extends GivenFile {
	read(): Promise<Uint8Array<ArrayBuffer>>;
}

/** What was given as one pack. */
export interface GivenPack {
	name: string;
	files: SourceFile[];
}

export interface Given {
	path: string;
	file: File;
}

/** The formats that not every browser has. */
const TYPES: Record<string, string> = { aif: 'audio/aiff', aiff: 'audio/aiff', m4a: 'audio/mp4', aac: 'audio/aac' };
export function playsHere(path: string): boolean {
	const type = TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()];
	return !type || el('audio').canPlayType(type) !== '';
}

/** False in a browser that lets the user pick files only. */
export const picksFolders = (): boolean => 'webkitdirectory' in HTMLInputElement.prototype;

/** The system's dialog for a folder, or for files. Nothing when the user leaves it. It opens only for a click. */
export function pickFiles(what: 'folder' | 'files'): Promise<Given[]> {
	return new Promise((resolve) => {
		const input = Object.assign(el('input'), { type: 'file', multiple: true, ...(what === 'folder' ? { webkitdirectory: true } : { accept: 'audio/*,.zip,application/zip' }) });
		input.className = 'given-files';
		input.hidden = true;
		const done = (files: Given[]) => {
			input.remove();
			resolve(files);
		};
		input.addEventListener('change', () => done([...(input.files ?? [])].map((file) => ({ path: file.webkitRelativePath || file.name, file }))));
		input.addEventListener('cancel', () => done([]));
		// In the page while it is open: a browser may forget one that is not.
		document.body.append(input);
		input.click();
	});
}

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));

async function filesBelow(entry: FileSystemEntry): Promise<Given[]> {
	const path = entry.fullPath.replace(/^\//, '');
	if (entry.isFile) return [{ path, file: await fileOf(entry as FileSystemFileEntry) }];
	const reader = (entry as FileSystemDirectoryEntry).createReader();
	const files: Given[] = [];
	// A folder answers with a hundred entries at a time, and with none at its end.
	for (;;) {
		const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
		if (!some.length) return files;
		for (const one of some) files.push(...(await filesBelow(one)));
	}
}

/** What was dropped, with what is in its folders. The event gives its files only until it has ended, so they are taken first. */
export async function droppedFiles(event: DragEvent): Promise<Given[]> {
	const taken = [...(event.dataTransfer?.items ?? [])].filter(({ kind }) => kind === 'file').map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }));
	const files: Given[] = [];
	for (const { entry, file } of taken) {
		if (entry) files.push(...(await filesBelow(entry)));
		else if (file) files.push({ path: file.name, file });
	}
	return files;
}

const isZip = (path: string) => /\.zip$/i.test(path);

async function inZip(file: File): Promise<SourceFile[]> {
	const zip = blobBytes(file);
	return (await zipEntries(zip)).map((entry) => ({ path: entry.path, size: entry.size, read: () => readZipEntry(zip, entry) }));
}

/** One pack of all that was given, each zip with the files in it, and the name it gets from its folder or its zip. */
export async function packOf(given: readonly Given[]): Promise<GivenPack> {
	const [only] = given;
	const files: SourceFile[] = [];
	for (const { path, file } of given) {
		if (!isZip(path)) files.push({ path, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) });
		else for (const inside of await inZip(file)) files.push(given.length === 1 ? inside : { ...inside, path: `${path.replace(/\.zip$/i, '')}/${inside.path}` });
	}
	const pack = withoutTopFolder(files);
	return { name: packName(pack.name ?? (given.length === 1 && only && isZip(only.path) ? only.path : undefined)), files: pack.files };
}
