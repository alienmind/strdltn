// The piano roll's model of a melody and the mini-notation it writes back. A note has a start and a length in cycles
// (one cycle is one bar), a pitch (a MIDI number for names and numbers, a scale degree under `.scale(...)`), a
// velocity and a chance. The writer gives the shortest plain form: one cycle as `"c3 ~ e3 g3"` with `~` rests,
// chords `[c3,e3]`, held notes `c3@2`, overlapping lines as a stack `"c3 e3, g2"`, several cycles as `"<[...] [...]>"`.
// See "Clip editors" in doc/ARCHITECTURE.md.
import { noteNameToMidi } from './arrangement.ts';
import type { ClipSource, TextEdit } from './clip.ts';
import { events, gcd, lcm, type MiniEvent, type MiniNode, mod, parseMini, period } from './mini.ts';
import { must } from './must.ts';

export interface RollNote {
	/** In cycles from the first shown cycle. */
	start: number;
	length: number;
	/** MIDI number (`c3` is 48, as upstream), or the scale degree, or the plain number of `n("...")`. */
	pitch: number;
	/** 0 to 1. */
	velocity: number;
	/** Probability it plays, 1 without `?`. */
	chance: number;
	/** Semitones off its scale degree, for a note outside the scale written `2#` (1) or `2b` (-1). Degrees only. */
	accidental?: number;
}

/** How the string writes its notes: names (`c3`), numbers (`60`), or scale degrees (`0 2 4` under `.scale`). */
export type NoteStyle = 'names' | 'numbers' | 'degrees';

export interface Melody {
	notes: RollNote[];
	/** How many cycles the string takes before it plays the same again (1 to 64). */
	period: number;
	style: NoteStyle;
	/** The string spelled with flats (`eb3`), so a write keeps them. */
	flats: boolean;
	/** The velocity lane can be written: `.velocity("...")` is a string, a number, or absent. */
	velocityWritable: boolean;
	/** The grid the notes fall on, as steps per cycle (4, 8, 16, 32), for the default snap. */
	grid: number;
}

/** The clip lengths the toolbar offers. The string's own period is offered too when it is another number. */
export const LENGTHS = [1, 2, 4, 8];
export const GRIDS = [4, 8, 16, 32];
const MAX_PERIOD = 16;

const NAMES_SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const NAMES_FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

/** `c3` -> 48, `eb4` -> 63, `c` -> 48 (octave 3), `cs3` -> 49: upstream's `noteToMidi`. Undefined for anything else. */
export function noteNumber(word: string): number | undefined {
	return noteNameToMidi(word);
}

/** 48 -> `c3`, 63 -> `eb4` or `d#4`. */
export function noteName(midi: number, flats = false): string {
	const names = flats ? NAMES_FLAT : NAMES_SHARP;
	return `${names[mod(midi, 12)]}${Math.floor(midi / 12) - 1}`;
}

/** Semitones of the scales upstream knows by these names (tonal's), from the root. */
const SCALES: Record<string, number[]> = {
	major: [0, 2, 4, 5, 7, 9, 11],
	ionian: [0, 2, 4, 5, 7, 9, 11],
	minor: [0, 2, 3, 5, 7, 8, 10],
	aeolian: [0, 2, 3, 5, 7, 8, 10],
	dorian: [0, 2, 3, 5, 7, 9, 10],
	phrygian: [0, 1, 3, 5, 7, 8, 10],
	'phrygian dominant': [0, 1, 4, 5, 7, 8, 10],
	lydian: [0, 2, 4, 6, 7, 9, 11],
	mixolydian: [0, 2, 4, 5, 7, 9, 10],
	locrian: [0, 1, 3, 5, 6, 8, 10],
	'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
	'melodic minor': [0, 2, 3, 5, 7, 9, 11],
	'major pentatonic': [0, 2, 4, 7, 9],
	pentatonic: [0, 2, 4, 7, 9],
	'minor pentatonic': [0, 3, 5, 7, 10],
	blues: [0, 3, 5, 6, 7, 10],
	'major blues': [0, 2, 3, 4, 7, 9],
	'minor blues': [0, 3, 5, 6, 7, 10],
	chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
	'whole tone': [0, 2, 4, 6, 8, 10],
};

/** The modes the scale menus offer, one name per scale of `SCALES` (no aliases). */
export const SCALE_MODES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'harmonic minor', 'melodic minor', 'phrygian dominant', 'major pentatonic', 'minor pentatonic', 'blues', 'whole tone', 'chromatic'];

/** `C:minor` -> root 48 and the steps. `D4:dorian` -> root 62. Undefined for a scale we do not know. */
export function readScale(name: string | undefined): { root: number; steps: number[] } | undefined {
	if (!name) return undefined;
	const [tonic = '', ...rest] = name.replaceAll(':', ' ').trim().split(/\s+/);
	const root = noteNumber(tonic);
	const steps = SCALES[rest.join(' ').toLowerCase()];
	if (root === undefined || !steps) return undefined;
	return { root, steps };
}

/** The MIDI number of scale degree `degree`, as upstream's `scaleStep` (degree 7 of a seven-note scale is the octave). */
export function degreeToMidi(degree: number, scale: { root: number; steps: number[] }): number {
	const length = scale.steps.length;
	return scale.root + (scale.steps[mod(degree, length)] ?? NaN) + 12 * Math.floor(degree / length);
}

/** The string's notes for `cycles` cycles from cycle `from`, or why it cannot be read as notes. */
export function readMelody(source: ClipSource, cycles: number, from = 0): Melody | { error: string } {
	if (!source.literal) return { error: source.reason ?? 'no string' };
	const node = parseMini(source.literal.text);
	if ('error' in node) return { error: `the string is not read: ${node.error}` };
	const p = period(node, MAX_PERIOD);
	if (p > MAX_PERIOD) return { error: `the string plays for more than ${MAX_PERIOD} cycles before it repeats` };
	const style: NoteStyle = source.call === 'n' ? 'degrees' : 'names';
	let sawName = false;
	let sawNumber = false;
	let flats = false;
	const velocity = readVelocity(source);
	const notes: RollNote[] = [];
	for (let c = 0; c < cycles; c++) {
		for (const event of events(node, from + c)) {
			let pitch: number | undefined;
			const degree = style === 'degrees' ? readDegree(event.value) : undefined;
			if (style === 'degrees') pitch = degree?.degree;
			else {
				pitch = noteNumber(event.value);
				if (pitch !== undefined) sawName = true;
				else if ((pitch = wholeNumber(event.value)) !== undefined) sawNumber = true;
				if (/^[a-gA-G][bf]/.test(event.value)) flats = true;
			}
			if (pitch === undefined) return { error: `"${event.value}" is not ${style === 'degrees' ? 'a whole number' : 'a note'}` };
			const v = velocity.at(from + c, event.begin);
			notes.push({ start: c + event.begin, length: event.end - event.begin, pitch, velocity: v, chance: event.chance, ...(degree?.accidental ? { accidental: degree.accidental } : {}) });
		}
	}
	if (sawName && sawNumber) return { error: 'the string mixes note names and numbers' };
	const grid = GRIDS.find((g) => notes.every((n) => onGrid(n.start * g) && onGrid((n.start + n.length) * g))) ?? 16;
	return { notes, period: p, style: style === 'degrees' ? 'degrees' : sawNumber ? 'numbers' : 'names', flats, velocityWritable: velocity.writable, grid };
}

function wholeNumber(word: string): number | undefined {
	return /^-?\d+$/.test(word) ? Number(word) : undefined;
}

/** `2` is degree 2; `2#` degree 2 a semitone up; `-1b`, `3##`, `3s`, `3f` as upstream's tonal reads them. */
export function readDegree(word: string): { degree: number; accidental: number } | undefined {
	const match = /^(-?\d+)([#sbf]*)$/.exec(word);
	if (!match) return undefined;
	const [, degree = '', accidentals = ''] = match;
	const accidental = [...accidentals].reduce((sum, c) => sum + (c === '#' || c === 's' ? 1 : -1), 0);
	return { degree: Number(degree), accidental };
}

/** A degree as the string writes it: `2`, `2#`, `2b`. */
export function degreeToken(degree: number, accidental = 0): string {
	const marks = (accidental > 0 ? '#' : 'b').repeat(Math.abs(Math.round(accidental)));
	return `${Math.round(degree)}${marks}`;
}

function onGrid(x: number): boolean {
	return Math.abs(x - Math.round(x)) < 1e-6;
}

/** The velocity at a moment of a cycle: from a `.velocity("...")` string, a number, or 1. */
function readVelocity(source: ClipSource): { at(cycle: number, t: number): number; writable: boolean } {
	const v = source.velocity;
	if (!v) return { at: () => 1, writable: true };
	if (v.kind === 'number') return { at: () => v.value, writable: true };
	if (v.kind === 'other') return { at: () => 1, writable: false };
	const node = parseMini(v.literal.text);
	if ('error' in node) return { at: () => 1, writable: false };
	return {
		writable: true,
		at(cycle, t) {
			const hit = events(node, cycle).find((e) => e.begin <= t + 1e-9 && t < e.end - 1e-9);
			const value = hit ? Number(hit.value) : 1;
			return Number.isFinite(value) ? value : 1;
		},
	};
}

/** A note's start and end on a grid of `slots` per cycle. */
interface Placed {
	start: number;
	end: number;
	tokens: string[];
	velocity: number;
	chance: number;
}

/** The smallest number of equal slots per cycle that every start and end falls on. Undefined above 192. */
function slotsFor(times: number[]): number | undefined {
	let slots = 1;
	for (const t of times) {
		const den = denominator(t);
		if (den === undefined) return undefined;
		slots = lcm(slots, den);
		if (slots > 192) return undefined;
	}
	return slots;
}

function denominator(x: number): number | undefined {
	for (let den = 1; den <= 192; den++) if (onGrid(x * den)) return den;
	return undefined;
}

function chanceSuffix(chance: number): string {
	if (chance >= 1 - 1e-9) return '';
	const drop = Math.round((1 - chance) * 100) / 100;
	return drop === 0.5 ? '?' : `?${drop}`;
}

/**
 * The mini-notation of one cycle of notes (starts and lengths within 0 to 1), and the velocity string that goes with
 * it, slot for slot. Overlapping lines become a stack; notes with the same start and length are one chord.
 */
function writeCycle(notes: { start: number; length: number; pitch: number; token: string; velocity: number; chance: number }[]): { notes: string; velocity: string } {
	if (!notes.length) return { notes: '~', velocity: '~' };
	// Chords: notes that start and end together.
	const chords: Placed[] = [];
	// By start, the highest first: the tune is the first line of a stack, as it is usually written. A chord lists its
	// notes from the lowest, so each lower note goes in front.
	for (const note of [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch)) {
		const end = note.start + note.length;
		const same = chords.find((c) => Math.abs(c.start - note.start) < 1e-9 && Math.abs(c.end - end) < 1e-9 && Math.abs(c.chance - note.chance) < 1e-9);
		if (same) {
			if (!same.tokens.includes(note.token)) same.tokens.unshift(note.token);
			same.velocity = Math.max(same.velocity, note.velocity);
		} else chords.push({ start: note.start, end, tokens: [note.token], velocity: note.velocity, chance: note.chance });
	}
	// Voices: each chord goes to the first line that is free at its start.
	const voices: Placed[][] = [];
	for (const chord of chords) {
		const voice = voices.find((v) => must(v[v.length - 1], 'the last chord of a voice').end <= chord.start + 1e-9);
		if (voice) voice.push(chord);
		else voices.push([chord]);
	}
	const noteParts: string[] = [];
	// One velocity per slot of the whole cycle: a stack in `.velocity()` would play every note once per line.
	const all = voices.flat();
	const vSlots = slotsFor(all.flatMap((c) => [c.start, c.end])) ?? 16;
	const vTokens: string[] = new Array(vSlots).fill('~');
	for (const chord of all) {
		const at = Math.round(chord.start * vSlots);
		vTokens[at] = vTokens[at] === '~' ? number(chord.velocity) : number(Math.max(Number(vTokens[at]), chord.velocity));
	}
	for (const voice of voices) {
		const slots = slotsFor(voice.flatMap((c) => [c.start, c.end])) ?? 16;
		const out: string[] = [];
		let at = 0;
		for (const chord of voice) {
			const start = Math.round(chord.start * slots);
			const end = Math.max(start + 1, Math.round(chord.end * slots));
			for (; at < start; at++) out.push('~');
			const body = chord.tokens.length > 1 ? `[${chord.tokens.join(',')}]` : chord.tokens[0];
			out.push(`${body}${chanceSuffix(chord.chance)}${end - start > 1 ? `@${end - start}` : ''}`);
			at = end;
		}
		for (; at < slots; at++) out.push('~');
		noteParts.push(slotText(out, slots));
	}
	return { notes: noteParts.join(', '), velocity: compactSlots(vTokens) };
}

/** Velocity slots with the rests folded: `0.5 ~ ~ ~ 1 ~ ~ ~` -> `0.5 1` when every value falls on the coarser grid. */
function compactSlots(tokens: string[]): string {
	const used = tokens.map((t, i) => (t === '~' ? -1 : i)).filter((i) => i >= 0);
	if (!used.length) return '~';
	const step = used.reduce((g, i) => gcd(g, i), tokens.length);
	const coarse = tokens.filter((_, i) => i % step === 0);
	return slotText(coarse, coarse.length);
}

/** A bar of more slots than this has its rests counted: one note a little off the grid needs 64 of them. */
const FINE = 32;

/** The slots as a string, on a fine grid with `~@11` for eleven rests in a row. */
function slotText(out: readonly string[], slots: number): string {
	if (slots <= FINE) return out.join(' ');
	return out.join(' ').replace(/~( ~)+/g, (rests) => `~@${(rests.length + 1) / 2}`);
}

function number(x: number): string {
	return String(Math.round(x * 100) / 100);
}

/** A cycle's text is one step of `< >`: a group in brackets unless it is a single word. */
function asStep(text: string): string {
	return /[\s,]/.test(text) ? `[${text}]` : text;
}

/**
 * The note string and the velocity string for `notes` over `cycles` cycles shown from cycle `from`. Cycles that repeat
 * are written once (`<a b>` for a b a b); a clip shown from another cycle than 0 is turned so that cycle `from` of the
 * song plays the first shown cycle.
 */
export function writeMelody(notes: RollNote[], cycles: number, style: NoteStyle, flats: boolean, from = 0): { notes: string; velocity: string } {
	const perCycle: { notes: string; velocity: string }[] = [];
	for (let c = 0; c < cycles; c++) {
		const inCycle = notes
			.filter((n) => n.start >= c - 1e-9 && n.start < c + 1 - 1e-9)
			.map((n) => ({
				start: n.start - c,
				// A note does not cross the bar line: one cycle of `< >` ends there.
				length: Math.min(n.length, c + 1 - n.start),
				pitch: n.pitch,
				token: style === 'names' ? noteName(Math.round(n.pitch), flats) : style === 'degrees' ? degreeToken(n.pitch, n.accidental) : String(Math.round(n.pitch)),
				velocity: n.velocity,
				chance: n.chance,
			}));
		perCycle.push(writeCycle(inCycle));
	}
	// The shortest period that repeats.
	let p = cycles;
	for (let candidate = 1; candidate <= cycles; candidate++) {
		if (cycles % candidate) continue;
		const repeats = perCycle.every((c, i) => {
			const same = perCycle[i % candidate];
			return c.notes === same?.notes && c.velocity === same.velocity;
		});
		if (repeats) {
			p = candidate;
			break;
		}
	}
	const loop = perCycle.slice(0, p);
	// Element i of `<...>` plays in song cycle i (mod p); shown cycle j is song cycle from + j.
	const turned = loop.map((_, i) => must(loop[mod(i - from, p)], 'a cycle of the loop'));
	const [only] = turned;
	if (p === 1 && only) return { notes: only.notes, velocity: only.velocity };
	return {
		notes: `<${turned.map((c) => asStep(c.notes)).join(' ')}>`,
		velocity: `<${turned.map((c) => asStep(c.velocity)).join(' ')}>`,
	};
}

/**
 * The notes to write for `notes` over `shown` cycles from cycle `from`. The length in the toolbar only says how much is
 * shown: with fewer cycles shown than the string's period, the shown cycles take `notes` and the others keep what the
 * string plays there, so the whole loop is written again from cycle 0 and nothing past the view is lost.
 */
export function wholeLoop(source: ClipSource, notes: RollNote[], shown: number, from: number): { notes: RollNote[]; cycles: number; from: number } {
	const asShown = { notes, cycles: shown, from };
	const probe = readMelody(source, 1);
	if ('error' in probe || probe.period <= shown) return asShown;
	const p = probe.period;
	const all = readMelody(source, p);
	if ('error' in all) return asShown;
	const isShown = (cycle: number) => mod(cycle - from, p) < shown;
	const kept = all.notes.filter((n) => !isShown(Math.floor(n.start + 1e-9)));
	const placed = notes.map((n) => ({ ...n, start: mod(from + n.start, p) }));
	return { notes: [...kept, ...placed].sort((a, b) => a.start - b.start), cycles: p, from: 0 };
}

/**
 * The velocity of a note drawn at `start`: that of the notes that start with it, since `.velocity(...)` has one value for
 * all of them; else that of the clip when all its notes have the same, else 1.
 */
export function drawnVelocity(notes: readonly { start: number; velocity: number }[], start: number): number {
	const together = notes.find((n) => Math.abs(n.start - start) < 1e-6);
	if (together) return together.velocity;
	const first = notes[0]?.velocity;
	return first !== undefined && notes.every((n) => n.velocity === first) ? first : 1;
}

/** Every velocity is the same: the string says one number. */
function flatVelocity(text: string): string {
	const words = text.match(/[\d.]+/g) ?? [];
	return words.length && words.every((w) => w === words[0]) ? words[0]! : text;
}

/**
 * The edits that write `notes` into the part, or the reason they cannot be written. `velocity`: the velocities were
 * changed by hand, so `.velocity(...)` is written or updated; otherwise it is left as it is.
 */
export function melodyEdits(
	code: string,
	source: ClipSource,
	notes: RollNote[],
	cycles: number,
	options: { style: NoteStyle; flats: boolean; velocity: boolean; from?: number },
): { edits: TextEdit[] } | { refused: string } {
	if (!source.literal) return { refused: source.reason ?? 'the notes are not a string' };
	if (code.slice(source.literal.from, source.literal.to) !== source.literal.text) return { refused: 'the code changed' };
	const loop = wholeLoop(source, notes, cycles, options.from ?? 0);
	const text = writeMelody(loop.notes, loop.cycles, options.style, options.flats, loop.from);
	const edits: TextEdit[] = [{ from: source.literal.from, to: source.literal.to, insert: text.notes }];
	if (options.velocity) {
		const v = source.velocity;
		const value = flatVelocity(text.velocity);
		const quoted = /^[\d.]+$/.test(value) ? value : `"${value}"`;
		if (!v) edits.push({ from: source.callEnd!, to: source.callEnd!, insert: `.velocity(${quoted})` });
		else if (v.kind === 'string') edits.push({ from: v.literal.from - 1, to: v.literal.to + 1, insert: quoted });
		else if (v.kind === 'number') edits.push({ from: v.from, to: v.to, insert: quoted });
		else return { refused: 'the velocity is set by code (a slider or a signal), not written' };
	}
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** The notes the engine played, as the page draws them: start and length in cycles from the first shown cycle. */
export interface PlayedNote {
	start: number;
	length: number;
	/** MIDI number, when the hap had a pitch. */
	pitch?: number;
	velocity?: number;
	/** The sound, for drums: `bd`, `bd:3`. */
	sound?: string;
}

/** Re-exported for the tests. */
export type { MiniEvent, MiniNode };
