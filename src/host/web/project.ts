// The files, the project and the places of the tool on the page: over the browser's storage (files.ts, fileTree.ts).
import { manifest } from 'strdltn:manifest';
import type { Disk, Home, Project, Watcher } from '../model/model';
import { Place } from '../model/place';
import { type On, Signal } from '../model/signal';
import { type Change, files, matcher, PICKED, ROOT, STORAGE, TOOL } from './files';
import type { Upload } from './protocol';
import { ask, post } from './shell';

/** A file written to this realm goes to the user's downloads. */
const DOWNLOAD = 'download:';

export const here = (path: string): Place => Place.in('file://', path);

export const disk: Disk = {
	read: (file) => files.read(file.path),
	text: async (file) => new TextDecoder().decode(await files.read(file.path)),
	write: async (file, content) => {
		const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
		if (file.realm === DOWNLOAD) post({ type: 'download', name: file.name, data: new Blob([bytes.slice()]) });
		else await files.write(file.path, bytes);
	},
	list: async (folder) => files.list(folder.path),
	facts: async (place) => {
		const facts = files.facts(place.path);
		return facts && { folder: facts.folder, size: facts.size, written: facts.mtime };
	},
	makeFolder: (folder) => files.makeFolder(folder.path),
	move: (from, to, { replace } = {}) => files.move(from.path, to.path, replace),
	remove: (place) => files.remove(place.path),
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
	askWhere: async (suggested) => Place.in(DOWNLOAD, suggested.name),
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
	find: async (glob, { without, most } = {}) => {
		const [wanted, out] = [matcher(glob), without ? matcher(without) : () => false];
		return files.paths().filter((path) => wanted(path) && !out(path)).slice(0, most).map(here);
	},
	watch: (glob, folder): Watcher => {
		const test = matcher(glob, folder?.path);
		const heard = { create: new Signal<Place>(), change: new Signal<Place>(), remove: new Signal<Place>() } satisfies Record<Change['kind'], Signal<Place>>;
		const listening = files.onChange((changes) => {
			for (const { kind, path } of changes) if (test(path)) heard[kind].fire(here(path));
		});
		const on = ({ on: listen }: Signal<Place>): On<Place> => listen;
		return { onCreate: on(heard.create), onChange: on(heard.change), onRemove: on(heard.remove), dispose: () => listening.dispose() };
	},
};

export const home: Home = { version: manifest.version, mode: 'production', tool: here(TOOL), kept: here(STORAGE), keptHere: here(`${STORAGE}/project`) };
