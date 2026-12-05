// What the Rack draws for the calls that pick or copy notes: the order `arp` plays a chord's notes in, and the echoes
// `off` lays over the notes. The page draws them (src/devices/components/arp.ts, off.ts).
//
// To change the behavior, add a case to notePictures.test.ts first.
import { events, parseMini } from '../mini.ts';

/** A note of a picture: where it is in the cycle (0 to 1) and its row (a chord's note, a pitch). */
export interface NoteBlock {
	begin: number;
	end: number;
	row: number;
}

/** The string inside quotes, or undefined when the argument is not a string. */
function unquote(text: string): string | undefined {
	return /^\s*(["'`])([\s\S]*)\1\s*$/.exec(text)?.[2];
}

/**
 * The steps of `arp("0 [0,2] 1")` in its first cycle: each index, wrapped by the chord's size as @strudel/core 1.2.6's
 * `arp` does (`haps[i % haps.length]`). `rows` is how many notes the chord has, or the highest index plus one when the
 * chord is not known. Undefined when the argument is not mini-notation of numbers.
 */
export function arpSteps(text: string, chordSize?: number): { steps: NoteBlock[]; rows: number } | undefined {
	const source = unquote(text);
	if (source === undefined) return undefined;
	const node = parseMini(source);
	if ('error' in node) return undefined;
	const raw = events(node, 0).map((e) => ({ begin: e.begin, end: e.end, index: Number(e.value) }));
	if (!raw.length || raw.some((e) => !Number.isInteger(e.index) || e.index < 0)) return undefined;
	const size = chordSize && chordSize > 0 ? chordSize : Math.max(...raw.map((e) => e.index)) + 1;
	// @credits Strudel (@strudel/core 1.2.6): an index past the chord wraps around it.
	return { steps: raw.map((e) => ({ begin: e.begin, end: e.end, row: e.index % size })), rows: size };
}

/** The most notes that start together in the first cycle: the chord's size, as far as the notes say. */
export function chordSize(notes: readonly { start: number }[]): number | undefined {
	const counts = new Map<number, number>();
	for (const n of notes) if (n.start < 1) counts.set(n.start, (counts.get(n.start) ?? 0) + 1);
	const most = Math.max(0, ...counts.values());
	return most > 1 ? most : undefined;
}

/** What an `off(...)` call says: how late the copy comes, in cycles, and how many semitones it is moved. */
export interface OffCall {
	/** Cycles, when the time is a number or a fraction (`1/8`, `.25`). */
	time?: number;
	/** The time as the code writes it. */
	timeText: string;
	/** `x => x.add(12)` or `x.add(note(12))`: semitones. Undefined when the copy is changed some other way. */
	semitones?: number;
	/** The function as the code writes it, for the card to say. */
	fn: string;
}

/** `1/8`, `.25`, `0.125`: a number written as a number or a fraction, which the Rack's knobs read as a pattern. */
export function fractionOf(text: string): number | undefined {
	const t = text.trim();
	const fraction = /^(-?\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/.exec(t);
	if (fraction) return Number(fraction[1]) / Number(fraction[2]);
	return /^-?\d*\.?\d+$/.test(t) ? Number(t) : undefined;
}

/** Reads `off(1/8, x => x.add(12))` as its piece of code (without the dot). Undefined for anything else. */
export function readOff(piece: string): OffCall | undefined {
	const match = /^off\s*\(([\s\S]*)\)\s*$/.exec(piece.trim());
	if (!match?.[1]) return undefined;
	const args = match[1];
	const comma = args.indexOf(',');
	const timeText = (comma < 0 ? args : args.slice(0, comma)).trim();
	const fn = comma < 0 ? '' : args.slice(comma + 1).trim();
	const add = /\.add\(\s*(?:note\(\s*)?(-?\d+(?:\.\d+)?)\s*\)?\s*\)/.exec(fn);
	const only = add && /^\(?\s*\w+\s*\)?\s*=>\s*\w+\s*\.add\([^()]*(\([^()]*\))?[^()]*\)\s*$/.test(fn);
	const time = fractionOf(timeText);
	return { timeText, fn, ...(time !== undefined ? { time } : {}), ...(add?.[1] && only ? { semitones: Number(add[1]) } : {}) };
}

/**
 * The echoes `off` adds to `notes` (start and length in cycles, pitch in semitones) in the first cycle: each note
 * `time` later, moved by `semitones`; one that runs past the cycle comes round to its start, as the next cycle's copy
 * of the last note does.
 */
export function offEchoes(notes: readonly { start: number; length: number; pitch: number }[], time: number, semitones = 0): { start: number; length: number; pitch: number }[] {
	return notes
		.filter((n) => n.start < 1)
		.map((n) => ({ start: (((n.start + time) % 1) + 1) % 1, length: n.length, pitch: n.pitch + semitones }));
}
