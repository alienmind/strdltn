import { disk, type Entry, home, Place, project, type Song, songs } from '#host';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { STRDLTN_DIR, STRDLTN_GITIGNORE, type StrdltnKind, strdltnSegments } from '../shared/workspace';

/** Whether a place is a song: a `.strudel` file, or a song that has no file yet. */
export function isSong(place: Place | undefined): place is Place {
	if (!place) return false;
	if (place.path.endsWith('.strudel')) return true;
	const song = songs.find(place);
	return !!song?.unsaved && song.strudel;
}

/** What stands in for a project while no folder is open: the caches, the stages of the tutorial. */
export const ownFolder = (): Place => home.kept.at('project');

/** The first folder of the project, or the one that stands in for it. */
export const workFolder = (): Place => project.folders[0]?.place ?? ownFolder();

/** The folder a song's samples, firmwares and caches are looked for in. A song without a file belongs to the first one. */
export const homeOf = (song: Place): Place => project.folderOf(song) ?? workFolder();

/** Every folder that may hold a cache. */
export const cacheFolders = (): Place[] => [...project.folders.map(({ place }) => place), ownFolder()];

/** Where a file made from a song goes: beside it, for an unsaved one into the project, and without a project the user says. */
export async function besideSong(song: Song, name: string, endings: Record<string, string[]>): Promise<Place | undefined> {
	if (!song.unsaved) return song.place.folder.at(name);
	const folder = project.folders[0]?.place;
	return folder ? folder.at(name) : disk.askWhere(Place.onDisk(join(homedir(), name)), endings);
}

/** `<workspace>/.strdltn/cache[/...sub]`. */
export function strdltnCacheDir(workspaceFolder: Place, ...sub: string[]): Place {
	return workspaceFolder.at(...strdltnSegments('cache', ...sub));
}

/** `<workspace>/.strdltn/tmp[/...sub]`. */
export function strdltnTmpDir(workspaceFolder: Place, ...sub: string[]): Place {
	return workspaceFolder.at(...strdltnSegments('tmp', ...sub));
}

/** What is in a folder, by name; nothing when it is not there or does not open. */
export async function listed(folder: Place): Promise<Entry[]> {
	const entries = (await disk.list(folder).catch(() => undefined)) ?? [];
	return entries.sort((a, b) => a.name.localeCompare(b.name));
}

/** Ensures `<workspace>/.strdltn/<kind>[/...sub]` exists along with `.strdltn/.gitignore` ignoring `*`. */
export async function ensureStrdltnDir(workspaceFolder: Place, kind: StrdltnKind, ...sub: string[]): Promise<Place> {
	const target = workspaceFolder.at(...strdltnSegments(kind, ...sub));
	await disk.makeFolder(target);
	const ignore = workspaceFolder.at(STRDLTN_DIR, '.gitignore');
	if (!(await disk.facts(ignore))) await disk.write(ignore, STRDLTN_GITIGNORE);
	return target;
}
