// The files, the project and the places of the tool on the page: over the browser's storage (files.ts, fileTree.ts).
import type { Disk, Home, Project, Watcher } from '../model/model';
import { Place } from '../model/place';
import { type On, Signal, together } from '../model/signal';
import { DOWNLOAD_SCHEME, EXTENSION, files as kept, FileSystemError, FileType, PICKED, RelativePattern, ROOT, STORAGE } from './files';
import type { Upload } from './protocol';
import { ask } from './shell';
import { Uri } from './uri';

const here = (path: string) => Place.in('file://', path);
export const placeOf = (uri: Uri): Place => Place.in(uri.authority || uri.scheme === 'file' ? `${uri.scheme}://${uri.authority}` : `${uri.scheme}:`, uri.path);
export function uriOf({ realm, path }: Place): Uri {
	const at = realm.indexOf(':');
	return Uri.from({ scheme: realm.slice(0, at), authority: realm.slice(at + 1).replace(/^\/\//, ''), path });
}

async function unlessMissing<T>(work: Promise<T>): Promise<T | undefined> {
	try {
		return await work;
	} catch (error) {
		if (error instanceof FileSystemError && error.code === 'FileNotFound') return undefined;
		throw error;
	}
}

export const disk: Disk = {
	read: (file) => kept.readFile(uriOf(file)),
	text: async (file) => new TextDecoder().decode(await kept.readFile(uriOf(file))),
	write: (file, content) => kept.writeFile(uriOf(file), typeof content === 'string' ? new TextEncoder().encode(content) : content),
	list: async (folder) => (await unlessMissing(kept.readDirectory(uriOf(folder))))?.map(([name, type]) => ({ name, folder: type === FileType.Directory })),
	facts: async (place) => {
		const stat = await unlessMissing(kept.stat(uriOf(place)));
		return stat && { folder: stat.type === FileType.Directory, size: stat.size, written: stat.mtime };
	},
	makeFolder: (folder) => kept.createDirectory(uriOf(folder)),
	move: (from, to, { replace = false } = {}) => kept.rename(uriOf(from), uriOf(to), { overwrite: replace }),
	remove: (place) => kept.delete(uriOf(place)),
	ask: async ({ endings, several = false }) => {
		const accept = Object.values(endings).flat().filter((ending) => ending !== '*').map((ending) => `.${ending}`);
		const answer = await ask({ kind: 'open', accept, many: several });
		if (!Array.isArray(answer)) return [];
		const picked: Place[] = [];
		for (const { name, data } of answer as Upload[]) {
			const place = here(PICKED).at(name.replace(/\//g, '_'));
			await disk.write(place, data);
			picked.push(place);
		}
		return picked;
	},
	// What is written there becomes a download: the browser asks where it goes, or puts it with the others.
	askWhere: async (suggested) => Place.in(`${DOWNLOAD_SCHEME}:`, suggested.name),
};

const root = { name: 'strdltn', place: here(ROOT) };

export const project: Project = {
	folders: [root],
	onFolders: new Signal<void>().on,
	folderOf: (place) => (root.place.below(place) ? root.place : undefined),
	label: (place, withFolder) => {
		const parts = root.place.below(place);
		return parts ? [...(withFolder ? [root.name] : []), ...parts].join('/') : place.path;
	},
	find: async (glob, { without, most } = {}) => (await kept.find(glob, without, most)).map(placeOf),
	watch: (glob, folder): Watcher => {
		const watcher = kept.watch(folder ? new RelativePattern(uriOf(folder), glob) : glob);
		const on = (event: typeof watcher.onDidCreate): On<Place> => (listener) => event((uri) => listener(placeOf(uri)));
		return { onCreate: on(watcher.onDidCreate), onChange: on(watcher.onDidChange), onRemove: on(watcher.onDidDelete), dispose: () => together(watcher).dispose() };
	},
};

export const home: Home = { tool: here(EXTENSION), kept: here(STORAGE), keptHere: here(`${STORAGE}/project`) };
