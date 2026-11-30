// Songs as files in the Browser (#5): the name of a new track, its starter text, and what a rename may be. Pure, so the
// unit tests cover it; the host (src/extension/browser.ts) creates, renames and deletes the files.

export const SONG_EXT = '.strudel';
export const NEW_TRACK = 'New Track';

/** `New Track.strudel`, or `New Track 2.strudel` and on when that is taken. `taken` holds the file names of the folder. */
export function uniqueTrackName(taken: Iterable<string>, base = NEW_TRACK): string {
	const names = new Set([...taken].map((name) => name.toLowerCase()));
	if (!names.has(`${base}${SONG_EXT}`.toLowerCase())) return `${base}${SONG_EXT}`;
	for (let n = 2; ; n++) {
		const name = `${base} ${n}${SONG_EXT}`;
		if (!names.has(name.toLowerCase())) return name;
	}
}

/**
 * A new track plays something at once: a header the Browser reads (`@title`), a tempo and one kick. An empty file
 * would play silence and say nothing about how a song is written (decided by the lead on 2026-11-30).
 */
export function starterTrack(title: string): string {
	return [`// @title ${title}`, '// @by', '', 'setcpm(120/4)', '', '$kick: s("bd*4")', ''].join('\n');
}

/**
 * The file name a rename gives: what was typed, with `.strudel` added when it is missing. Refused when empty, with a
 * folder in it, or with a character Windows does not allow in a file name.
 */
export function renamedFile(typed: string, ext = SONG_EXT): { name: string } | { error: string } {
	let name = typed.trim();
	if (name.toLowerCase().endsWith(ext)) name = name.slice(0, -ext.length).trim();
	if (!name) return { error: 'The name is empty.' };
	if (/[\\/]/.test(name)) return { error: 'A name cannot hold a folder: no / or \\.' };
	if (/[<>:"|?*]/.test(name) || /[. ]$/.test(name)) return { error: 'The name has a character a file name cannot have.' };
	return { name: `${name}${ext}` };
}

/**
 * The Places of the Songs category: the folders of `strdltn.browser.folders`, each as the label its group gets. A
 * workspace folder path keeps its last part; two places with the same last part get their parent too.
 */
export function placeLabels(folders: string[]): string[] {
	const parts = folders.map((folder) => folder.replace(/[\\/]+$/, '').split(/[\\/]/).filter(Boolean));
	return parts.map((p, i) => {
		const last = p.at(-1) ?? folders[i];
		const clash = parts.some((q, j) => j !== i && q.at(-1) === last);
		return clash && p.length > 1 ? `${p.at(-2)}/${last}` : last;
	});
}
