// The piano roll's scale lock, as Live's Scale mode in a MIDI clip. Off, a part writes note names, `note("c3 eb3")`;
// on, it writes degrees of a scale, `n("0 2").scale("c:minor")` or `.scale(SCALE)` for the song's scale. Turning the
// lock on or off converts the part's string word by word, so rests, chords, weights, chances and `< >` cycles stay as
// they were written. A note outside the scale is written as upstream reads it, the degree below with a sharp (`2#`).
// See "Scale lock" in doc/ARCHITECTURE.md.
import type { ClipSource, TextEdit } from './clip.ts';
import { midiToDegree } from './midiRecord.ts';
import { degreeToMidi, degreeToken, noteName, noteNumber, readDegree, readScale } from './pianoroll.ts';
import { SONG_SCALE } from './songScale.ts';

type Scale = { root: number; steps: number[] };
type Edits = { edits: TextEdit[] } | { refused: string };

/** Calls after the string that need the part's scale: a part without one would stop. */
const SCALE_AWARE = new Set(['scaleTranspose', 'scaleTrans', 'strans']);

/** A MIDI note as a degree of the scale: `2`, or the degree below and a sharp (`2#`) for a note outside it. */
export function degreeWordOf(pitch: number, scale: Scale): string {
	const degree = midiToDegree(pitch, scale);
	return degreeToken(degree, pitch - degreeToMidi(degree, scale));
}

/** The MIDI note a degree word plays (`2#`), as upstream's tonal plays it. Undefined for a word that is no degree. */
export function midiOfDegreeWord(word: string, scale: Scale): number | undefined {
	const read = readDegree(word);
	return read && degreeToMidi(read.degree, scale) + read.accidental;
}

/** Minor thirds, sixths and sevenths read as flats (C minor: eb, ab, bb), and a flat root (`bb:major`) does too. */
export function scaleFlats(scale: Scale, name = ''): boolean {
	return scale.steps.some((s) => s === 3 || s === 8 || s === 10) || /^[a-g]b/i.test(name);
}

/** A word of the mini-notation: as src/shared/mini.ts reads one. */
const WORD = /[A-Za-z0-9#:'^][A-Za-z0-9#:'^.]*|-\d[\d.]*/y;
/** After these a number is a weight, a count, a speed or a chance, not a note. */
const MODIFIERS = '@!*/%?:';

/**
 * Every note word of a mini-notation string through `map`; the numbers of `@2`, `!2`, `*2`, `?0.3` and of an Euclid
 * `(3,8)` are not notes and stay. `bad`: the first word `map` had no answer for.
 */
export function mapNoteWords(text: string, map: (word: string) => string | undefined): { text: string } | { bad: string } {
	let out = '';
	let depth = 0;
	let at = 0;
	while (at < text.length) {
		const char = text[at];
		if (char === '(') depth++;
		if (char === ')') depth--;
		WORD.lastIndex = at;
		const word = depth === 0 ? WORD.exec(text)?.[0] : undefined;
		if (!word) {
			out += char;
			at++;
			continue;
		}
		const mapped = MODIFIERS.includes(text[at - 1] ?? ' ') ? word : map(word);
		if (mapped === undefined) return { bad: word };
		out += mapped;
		at += word.length;
	}
	return { text: out };
}

/** The span of the call's name, `note` or `n`, before the string's opening quote. */
function callName(code: string, source: ClipSource): { from: number; to: number } | undefined {
	const quote = (source.literal?.from ?? 0) - 1;
	const before = code.slice(Math.max(0, quote - 100), quote);
	const match = /\b(note|n)\s*\(\s*$/.exec(before);
	if (!match) return undefined;
	const from = quote - before.length + match.index;
	return { from, to: from + (match[1] ?? '').length };
}

/** Why the part's string cannot be converted, or undefined when it can. */
function notConvertible(source: ClipSource): string | undefined {
	if (!source.literal) return source.reason ?? 'the notes are not a string';
	if (source.off) return "the part's own notes are off: turn them on first";
	return undefined;
}

/**
 * Lock on: `note("g3 bb3")` becomes `n("0 2").scale("g:phrygian")`, or `.scale(SCALE)` with `follow`. A `.scale(...)`
 * the part has is replaced, so a part that quantized its notes to a scale keeps one call.
 */
export function scaleLockEdits(code: string, source: ClipSource, scale: { name: string; follow: boolean }): Edits {
	const why = notConvertible(source);
	if (why) return { refused: why };
	if (source.call !== 'note') return { refused: source.call === 'n' ? 'the part is already written in degrees' : 'the part plays no notes' };
	const steps = readScale(scale.name);
	if (!steps) return { refused: `"${scale.name}" is not a scale we can name` };
	const literal = source.literal!;
	const mapped = mapNoteWords(literal.text, (word) => {
		const midi = noteNumber(word) ?? (/^-?\d+$/.test(word) ? Number(word) : undefined);
		return midi === undefined ? undefined : degreeWordOf(midi, steps);
	});
	if ('bad' in mapped) return { refused: `"${mapped.bad}" is not a note` };
	const name = callName(code, source);
	if (!name) return { refused: 'the note call was not found' };
	const call = `.scale(${scale.follow ? SONG_SCALE : `"${scale.name}"`})`;
	const scaleEdit = source.scaleCall
		? { from: code.indexOf('.', source.scaleCall.from), to: source.scaleCall.to, insert: call }
		: { from: source.callEnd!, to: source.callEnd!, insert: call };
	const edits = [{ ...name, insert: 'n' }, { from: literal.from, to: literal.to, insert: mapped.text }, scaleEdit];
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** Lock off: `n("0 2").scale("g:phrygian")` becomes `note("g3 bb3")`, spelled as the scale is, without the scale call. */
export function scaleUnlockEdits(code: string, source: ClipSource): Edits {
	const why = notConvertible(source);
	if (why) return { refused: why };
	if (source.call !== 'n') return { refused: 'the part is not written in degrees' };
	const steps = source.scalePattern ? undefined : readScale(source.scale);
	if (!steps) return { refused: source.scale || source.scalePattern ? `the scale ${source.scaleCall?.arg ?? ''} is not one we can name` : 'the part has no scale' };
	const aware = source.transforms.find((t) => SCALE_AWARE.has(t));
	if (aware) return { refused: `.${aware}() after the string needs the scale` };
	const flats = scaleFlats(steps, source.scale);
	const literal = source.literal!;
	const mapped = mapNoteWords(literal.text, (word) => {
		const midi = midiOfDegreeWord(word, steps);
		return midi === undefined ? undefined : noteName(midi, flats);
	});
	if ('bad' in mapped) return { refused: `"${mapped.bad}" is not a degree` };
	const name = callName(code, source);
	if (!name) return { refused: 'the n call was not found' };
	const edits: TextEdit[] = [{ ...name, insert: 'note' }, { from: literal.from, to: literal.to, insert: mapped.text }];
	if (source.scaleCall) edits.push({ from: source.scaleCall.from, to: source.scaleCall.to, insert: '' });
	return { edits: edits.sort((a, b) => b.from - a.from) };
}
