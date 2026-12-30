// Edits on a text by offsets.
import type { SongEdit } from '../model/song';

/** Applies edits that are all made on `text` as it is. Undefined when two of them overlap. */
export function applyEdits(text: string, edits: readonly SongEdit[]): string | undefined {
	const sorted = edits.map((edit, i) => ({ ...edit, i })).sort((a, b) => a.from - b.from || a.to - b.to || a.i - b.i);
	let out = '';
	let at = 0;
	for (const edit of sorted) {
		if (edit.from < at) return undefined;
		out += text.slice(at, edit.from) + edit.insert;
		at = edit.to;
	}
	return out + text.slice(at);
}
