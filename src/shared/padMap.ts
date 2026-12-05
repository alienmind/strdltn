// The MIDI notes of a drum part's pads, as a comment above the part: `// @pads bd=36 sd=38`. Strudel has no form for
// which key of a controller plays which sound, so it is a tag comment (src/shared/tagComment.ts), as `// @drums` is.
// Without the comment the pads follow General MIDI (`padNotes` in src/shared/gmDrums.ts). Written by a pad clicked in
// MIDI map mode and the note-on that follows; read by recording into the part and by its live play (`.midiin`).
import { type Edits, readChains } from './chains.ts';
import type { PadMap } from './gmDrums.ts';
import { findTagComment, tagCommentEdit } from './tagComment.ts';

const PAD = /^([\w.:#-]+)=(\d{1,3})$/;

/** `bd=36 sd=38` -> `{ bd: 36, sd: 38 }`. Words that are not `sound=note` with a note of 0 to 127 are left out. */
export function parsePads(value: string): PadMap {
	const pads: PadMap = {};
	for (const word of value.trim().split(/\s+/)) {
		const [, sound, noteText] = PAD.exec(word) ?? [];
		const note = Number(noteText);
		if (sound && note <= 127) pads[sound] = note;
	}
	return pads;
}

/** The comment's value: `sound=note` words by note, low to high, so the comment reads as the controller is laid out. */
export function formatPads(pads: PadMap): string {
	return Object.entries(pads)
		.sort(([a, x], [b, y]) => x - y || a.localeCompare(b))
		.map(([sound, note]) => `${sound}=${note}`)
		.join(' ');
}

function partStart(code: string, chain: number): number | undefined {
	const model = readChains(code);
	return 'error' in model ? undefined : model.chains[chain]?.from;
}

/** The pads of part `chain`: its `// @pads` comment, empty without one. */
export function readPads(code: string, chain: number): PadMap {
	const from = partStart(code, chain);
	const found = from === undefined ? undefined : findTagComment(code, from, 'pads');
	return found ? parsePads(found.value) : {};
}

/**
 * Note `note` plays `sound` on part `chain`: the comment gets `sound=note`, and a sound that had that note loses it, so
 * one key plays one pad. The comment is written when the part has none. One edit.
 */
export function padsEdits(code: string, chain: number, sound: string, note: number): Edits {
	const from = partStart(code, chain);
	if (from === undefined) return { refused: 'No such part' };
	if (!/^[\w.:#-]+$/.test(sound)) return { refused: `Not a sound name: ${sound}` };
	if (!Number.isInteger(note) || note < 0 || note > 127) return { refused: `Not a MIDI note: ${note}` };
	const pads = Object.fromEntries(Object.entries(readPads(code, chain)).filter(([s, n]) => n !== note && s !== sound));
	const edit = tagCommentEdit(code, from, 'pads', formatPads({ ...pads, [sound]: note }));
	return { edits: edit ? [edit] : [] };
}
