import { disk, type Entry, type Place } from '#host';
import { STRDLTN_DIR, STRDLTN_GITIGNORE, type StrdltnKind, strdltnSegments } from '../shared/workspace';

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
