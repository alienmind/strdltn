// Note names as MIDI numbers and back, in a piece of code the hand has selected: `g#4@2 ~ [a4 b4]` is `68@2 ~ [69 71]`.
// Strudel plays both in `note(...)`. The rhythm around the notes stays as it is.
import { noteNameToMidi } from './arrangement.ts';
import { noteName } from './pianoroll.ts';

export type NoteWords = 'numbers' | 'names';

/** Below this a number is more likely a degree of a scale or the number of a sample than a pitch. */
const LOWEST = 24;
const HIGHEST = 127;
/** A word of mini-notation with what is right before it: after `@ * / ! ? : %` a number is no note but a length, a speed, a chance... */
const WORD = /([@*/!?:%.]?)([A-Za-z0-9_][A-Za-z0-9_#.]*)/g;
/** The hits, steps and turn of an Euclid rhythm, `c3(3,8,2)`. */
const EUCLID = /\([^()]*\)/g;
const QUOTED = /(["'`])((?:(?!\1).)*)\1/gs;

function translated(word: string, to: NoteWords): string | undefined {
	if (to === 'numbers') {
		const pitch = /^\d/.test(word) ? undefined : noteNameToMidi(word);
		return pitch === undefined ? undefined : String(pitch);
	}
	const pitch = /^\d+$/.test(word) ? Number(word) : Number.NaN;
	return pitch >= LOWEST && pitch <= HIGHEST ? noteName(pitch) : undefined;
}

/** One string of mini-notation in the other form, or undefined when a word of it is no note, so `bd` and `sine` are safe. */
function translateText(text: string, to: NoteWords): string | undefined {
	const euclids = [...text.matchAll(EUCLID)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
	let known = true;
	let changed = false;
	const out = text.replace(WORD, (whole: string, before: string, word: string, at: number) => {
		if (before || euclids.some((e) => at >= e.from && at < e.to)) return whole;
		const next = translated(word, to);
		if (next !== undefined) changed = true;
		// A string can hold both forms: a word that is in the wanted one already stays.
		else if (translated(word, to === 'numbers' ? 'names' : 'numbers') === undefined) known = false;
		return next ?? whole;
	});
	return known && changed ? out : undefined;
}

/**
 * The selected code with its notes in the other form, or undefined when there is none to change. With whole strings in the
 * selection only what is inside them is read; without a quote the selection is a piece of one string.
 */
export function translateNotes(selected: string, to: NoteWords): string | undefined {
	if (!/["'`]/.test(selected)) return translateText(selected, to);
	const out = selected.replace(QUOTED, (whole: string, quote: string, text: string, at: number) => {
		// `"<A@4 B@8>".pickRestart(X)` names clips. A string with no octave in it may name something else too, a bank or a chord.
		if (selected.startsWith('.pick', at + whole.length) || !/\d/.test(text)) return whole;
		const next = translateText(text, to);
		return next === undefined ? whole : `${quote}${next}${quote}`;
	});
	return out === selected ? undefined : out;
}
