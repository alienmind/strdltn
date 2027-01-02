// The import of a sample pack, worked out before a file is written: which files are sounds, where each goes, which ones the
// pack has already. A pack is the folders `<pack>_<category>` of the samples folder, so its sounds play as
// `s("mypack_bd:3")` or `s("bd:3").bank("mypack")`, the way every samples folder is read. The page (src/browser/) picks,
// reads and hashes the files, the host (src/extension/packImport.ts) writes them.
//
// A file keeps its name behind a number. The variations of a sound are its files in the order of their names, and a file
// added later must not move the ones a song plays, so it always gets a number after theirs.
import { classify, isPackCategory, PACK_CATEGORIES, type PackCategory, type Verdict } from './packRules.ts';
import { machineOf } from './rack/machines.ts';
import { AUDIO_FILE, plainWord, withoutAccents } from './sampleClip.ts';

/** A file the user gave: its path inside the pack with `/`, and its size in bytes. */
export interface GivenFile {
	path: string;
	size: number;
}

export interface SortedFile<File extends GivenFile = GivenFile> {
	file: File;
	/** What the name or the folder says. Undefined: nothing, and it goes to `misc`. */
	verdict: Verdict | undefined;
	/** Where it goes, until the user moves it. Undefined: it is left out. */
	category: PackCategory | undefined;
}

export interface Sorting<File extends GivenFile = GivenFile> {
	sounds: SortedFile<File>[];
	/** Sounds this browser cannot play (AIFF in Chrome). */
	unplayable: number;
	/** Files over `MAX_FILE` or without a byte. */
	wrongSize: number;
	/** Pictures, texts, projects. */
	others: number;
}

/** A sound larger than this is no sound of a pack, and would be read into the memory in one piece. */
export const MAX_FILE = 200 * 2 ** 20;
const AIFF = /\.aiff?$/i;
/** What macOS adds to a zip or a disk of another system: `._kick.wav` has the name of a sound and is none. */
const HIDDEN = /(^|\/)(\.|__MACOSX\/)/;

const byPath = (a: GivenFile, b: GivenFile) => a.path.localeCompare(b.path, 'en', { numeric: true });

export function sortFiles<File extends GivenFile>(files: readonly File[], playsAiff: boolean): Sorting<File> {
	const sorting: Sorting<File> = { sounds: [], unplayable: 0, wrongSize: 0, others: 0 };
	for (const file of [...files].sort(byPath)) {
		if (HIDDEN.test(file.path)) continue;
		if (!AUDIO_FILE.test(file.path)) sorting.others++;
		else if (AIFF.test(file.path) && !playsAiff) sorting.unplayable++;
		else if (!file.size || file.size > MAX_FILE) sorting.wrongSize++;
		else {
			const verdict = classify(file.path);
			sorting.sounds.push({ file, verdict, category: verdict?.category ?? 'misc' });
		}
	}
	return sorting;
}

/** The files without the one folder all of them are in, and its name: that is the pack. */
export function withoutTopFolder<File extends GivenFile>(files: readonly File[]): { name: string | undefined; files: File[] } {
	const seen = files.filter(({ path }) => !HIDDEN.test(path));
	const top = seen[0]?.path.includes('/') ? seen[0].path.slice(0, seen[0].path.indexOf('/')) : undefined;
	if (!top || !seen.every(({ path }) => path.startsWith(`${top}/`))) return { name: undefined, files: [...files] };
	return { name: top, files: seen.map((file) => ({ ...file, path: file.path.slice(top.length + 1) })) };
}

const MAX_NAME = 40;

/** A folder's or a zip's name as the name of a pack: `909 From Mars!` is `pack_909_from_mars`. */
export function packName(text: string | undefined): string {
	const plain = plainWord((text ?? '').replace(/\.zip$/i, '')).slice(0, MAX_NAME).replace(/_+$/, '');
	return /^[a-z]/.test(plain) ? plain : `pack${plain && `_${plain}`}`;
}

/** What is wrong with the name of a pack, or undefined. */
export function packNameProblem(name: string): string | undefined {
	if (!name) return 'The pack needs a name.';
	if (name !== packName(name)) return 'A name is a word of small letters, digits and _, that starts with a letter.';
	if (machineOf(name)) return `${name} is a drum machine of Strudel: its sounds would be replaced.`;
	return undefined;
}

/** A file of the pack as it is in the samples folder. `hash`: when it was asked for. */
export interface PackFile {
	path: string;
	size: number;
	hash?: string;
}

const NUMBERED = /^z*(\d{4,})_/;
const MAX_STEM = 60;

/** The folders of a pack, by its categories. */
export const packFolders = (pack: string): string[] => PACK_CATEGORIES.map(({ id }) => `${pack}_${id}`);

/** Whether `path` is a file the import may write: one of the pack's folders, and a name of its own making. */
export function isPackPath(pack: string, path: unknown): path is string {
	if (typeof path !== 'string' || packNameProblem(pack)) return false;
	const [folder = '', name = '', ...deeper] = path.split('/');
	return !deeper.length && folder.startsWith(`${pack}_`) && isPackCategory(folder.slice(pack.length + 1)) && NUMBERED.test(name) && /^[\w.-]+$/.test(name) && AUDIO_FILE.test(name);
}

/** The name of a file that comes after all of `there` in the order the samples folder is read in. */
function numberedName(path: string, there: readonly string[]): string {
	const name = path.slice(path.lastIndexOf('/') + 1);
	const ending = (AUDIO_FILE.exec(name)?.[0] ?? '').toLowerCase();
	const stem = withoutAccents(name.replace(AUDIO_FILE, '')).replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, MAX_STEM) || 'sound';
	const next = there.reduce((highest, one) => Math.max(highest, Number(NUMBERED.exec(one)?.[1] ?? -1)), -1) + 1;
	const numbered = `${String(next).padStart(4, '0')}_${stem}${ending}`;
	// In a folder somebody made by hand, `deep.wav` comes after every number.
	const last = there.reduce((a, b) => (a.localeCompare(b) > 0 ? a : b), '');
	let front = '';
	while (last && front.length <= last.length && last.localeCompare(front + numbered) > 0) front += 'z';
	return front + numbered;
}

export interface PackWrite<File extends GivenFile = GivenFile> {
	sound: SortedFile<File>;
	/** From the samples folder: `mypack_bd/0003_Kick_Deep.wav`. */
	to: string;
}

export interface PackPlan<File extends GivenFile = GivenFile> {
	writes: PackWrite<File>[];
	/** The pack has them already, or they are twice in what the user gave. */
	twice: SortedFile<File>[];
	bytes: number;
}

/** The sounds whose bytes have to be compared: only files of one size can be the same. */
export function sameSizes<File extends GivenFile>(sounds: readonly SortedFile<File>[], there: readonly PackFile[]): SortedFile<File>[] {
	const counts = new Map<number, number>();
	for (const size of [...sounds.map(({ file }) => file.size), ...there.map((file) => file.size)]) counts.set(size, (counts.get(size) ?? 0) + 1);
	return sounds.filter(({ file }) => (counts.get(file.size) ?? 0) > 1);
}

/** What the import writes. `hashes` has the sounds of `sameSizes`; a file of the pack is known in every category, where the user may have moved it. */
export function planImport<File extends GivenFile>(pack: string, sounds: readonly SortedFile<File>[], there: readonly PackFile[], hashes: ReadonlyMap<File, string>): PackPlan<File> {
	const known = new Set(there.flatMap(({ hash }) => hash ?? []));
	const names = new Map<string, string[]>();
	for (const { path } of there) {
		const [folder = '', name = ''] = path.split('/');
		names.set(folder, [...(names.get(folder) ?? []), name]);
	}
	const plan: PackPlan<File> = { writes: [], twice: [], bytes: 0 };
	for (const sound of sounds) {
		if (!sound.category) continue;
		const hash = hashes.get(sound.file);
		if (hash !== undefined && known.has(hash)) {
			plan.twice.push(sound);
			continue;
		}
		if (hash !== undefined) known.add(hash);
		const folder = `${pack}_${sound.category}`;
		const inFolder = names.get(folder) ?? [];
		const name = numberedName(sound.file.path, inFolder);
		names.set(folder, [...inFolder, name]);
		plan.writes.push({ sound, to: `${folder}/${name}` });
		plan.bytes += sound.file.size;
	}
	return plan;
}
