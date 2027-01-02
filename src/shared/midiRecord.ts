// Recording MIDI into a clip: the notes heard while the song plays, placed on the clip's grid. A take is a note on (and
// its note off) with the song's cycle it was heard at; the host collects them from the MIDI bridge or the computer
// keyboard of the clip tab, and at the end these functions turn them into the piano roll's notes or the step
// sequencer's hits, which the existing writers put into the line. Pure, for the unit tests. See "Recording into a
// clip" in doc/ARCHITECTURE.md.
import type { RollNote } from './pianoroll.ts';
import { degreeToMidi } from './pianoroll.ts';
import type { Drums } from './steps.ts';
import { type PadMap, padNotes } from './gmDrums.ts';
import { withVelocity } from './stepVelocity.ts';
import { rowOfPad, stepAt, withHits, withRowsFor } from './padTaps.ts';

const mod = (a: number, n: number) => ((a % n) + n) % n;
const EPS = 1e-9;

/**
 * The computer keyboard as one octave from C, as in most DAWs: the home row is the white keys, the row above the
 * black ones. Z and X move the octave down and up.
 */
export const KEYBOARD: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12 };
/** C4 (60) for a melody; C1 (36, the first pad of a drum rack) for drums, so A plays the first row. */
export const KEYBOARD_BASE = { melody: 60, drums: 36 } as const;

/** The MIDI note of a key, or undefined for a key that plays nothing. `octave`: the Z/X shift, in octaves. */
export function keyPitch(key: string, octave: number, kind: 'melody' | 'drums'): number | undefined {
	const step = KEYBOARD[key.toLowerCase()];
	if (step === undefined) return undefined;
	const pitch = KEYBOARD_BASE[kind] + 12 * octave + step;
	return pitch >= 0 && pitch <= 127 ? pitch : undefined;
}

/** Velocity of a key of the computer keyboard, which has none: 100 of 127, as Live plays it. */
export const KEY_VELOCITY = 100;

/**
 * When the recording starts after an arm at cycle `armedAt`: at the bar line after one whole bar of count-in. The
 * count-in starts at the next bar line, so it is always four beats long and the recording starts on a downbeat.
 */
export function recordStart(armedAt: number): { countIn: number; start: number } {
	const countIn = Math.max(0, Math.ceil(armedAt - EPS));
	return { countIn, start: countIn + 1 };
}

/** One note heard: the song's cycle of its note on and of its note off (undefined while it is held), MIDI pitch and velocity. */
export interface Take {
	on: number;
	off?: number;
	pitch: number;
	/** 1 to 127. */
	velocity: number;
	/** A pad tapped in a view: it says its sound, and its pitch is no note. */
	sound?: string;
}

/**
 * The takes as notes of a clip of `cycles` cycles that starts at song cycle `from`, snapped to `snap` steps a cycle.
 * Recording runs from `start` to `end` (song cycles); a note still held at `end` lasts until then. A note played up to
 * half a step early is pulled onto the first step. Starts wrap around the clip, so a take that crossed a loop of the
 * clip lands where it is heard. A note ends at its bar line (one cycle of `< >` ends there) and lasts at least one
 * step. Of two notes on the same step and pitch the later wins. Velocity 0 to 1, in hundredths.
 */
export function quantizeTakes(takes: Take[], clip: { from: number; cycles: number; snap: number; start: number; end: number }): RollNote[] {
	const { cycles, snap } = clip;
	const out = new Map<string, RollNote>();
	for (const take of takes) {
		if (take.on < clip.start - 0.5 / snap - EPS || take.on >= clip.end) continue;
		const heard = Math.max(clip.start, take.on);
		let start = Math.round(mod(heard - clip.from, cycles) * snap) / snap;
		if (start >= cycles - EPS) start = 0;
		const off = take.off === undefined ? clip.end : Math.min(clip.end, take.off);
		let length = Math.max(1, Math.round((off - Math.max(clip.start, take.on)) * snap)) / snap;
		length = Math.min(length, Math.floor(start + EPS) + 1 - start);
		const velocity = Math.round((Math.max(1, Math.min(127, take.velocity)) / 127) * 100) / 100;
		out.set(`${start}:${take.pitch}`, { start, length, pitch: take.pitch, velocity, chance: 1 });
	}
	return [...out.values()].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}

/**
 * A MIDI note as a degree of a scale, for a part written `n("0 2 4").scale(...)`: the degree that plays it, or the
 * nearest degree below for a note outside the scale.
 */
export function midiToDegree(pitch: number, scale: { root: number; steps: number[] }): number {
	const length = scale.steps.length;
	let best = 0;
	let bestMidi = -Infinity;
	for (let d = -8 * length; d <= 10 * length; d++) {
		const m = degreeToMidi(d, scale);
		if (m === pitch) return d;
		if (m < pitch && m > bestMidi) {
			best = d;
			bestMidi = m;
		}
	}
	return best;
}

/**
 * The clip after a recording. Replace: the recorded notes alone (nothing recorded leaves the clip as it was).
 * Overdub: the notes that were there and the recorded ones; a recorded note on the step and pitch of an old one
 * replaces it.
 */
export function mergeNotes(existing: RollNote[], recorded: RollNote[], overdub: boolean): RollNote[] {
	if (!recorded.length) return existing;
	if (!overdub) return recorded;
	const taken = new Set(recorded.map((n) => `${Math.round(n.start * 1e6)}:${n.pitch}`));
	return [...existing.filter((n) => !taken.has(`${Math.round(n.start * 1e6)}:${n.pitch}`)), ...recorded].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}

/** Write `.velocity(...)` for the recorded notes: only when they differ, or when the line already has a velocity string. */
export function recordedVelocity(notes: RollNote[], lineHasVelocityString: boolean): boolean {
	if (lineHasVelocityString) return true;
	return notes.some((n) => Math.abs(n.velocity - (notes[0]?.velocity ?? 1)) > 1e-6);
}

/**
 * The row of the step sequencer a drum note plays: the row whose pad that note is (`padNotes`: its `// @pads` note,
 * else its General MIDI drum, 38 -> the `sd` row), else the rows in order from C1 (36 the first row, 37 the
 * second...). Undefined: the note is ignored.
 */
export function drumRowFor(note: number, rows: string[], pads: PadMap = {}): number | undefined {
	const byPad = padNotes(rows, pads).indexOf(note);
	if (byPad >= 0) return byPad;
	const index = note - 36;
	return index >= 0 && index < rows.length ? index : undefined;
}

/** The row of a take: that of its sound for a pad, else that of its note. Undefined: none. */
export function takeRow(take: Take, rows: string[], pads: PadMap = {}): number | undefined {
	if (take.sound === undefined) return drumRowFor(take.pitch, rows, pads);
	const row = rowOfPad(rows, take.sound);
	return row < 0 ? undefined : row;
}

/**
 * The drums after a recording: each take on its row (`takeRow`) at the nearest step, wrapped around the cycle. A pad with
 * no row gets one. Replace clears every row first (and keeps the rows); overdub adds to what is there. A row that changed
 * loses its Euclid ring, as a hand edit does. Nothing recorded on any row leaves the drums as they were.
 */
export function recordDrums(drums: Drums, takes: Take[], window: { from: number; start: number; end: number }, overdub: boolean, pads: PadMap = {}): Drums {
	const { steps } = drums;
	const heard = takes.filter((take) => take.on >= window.start - 0.5 / steps - EPS && take.on < window.end);
	const wide = withRowsFor(drums, heard.flatMap((take) => take.sound ?? []));
	const names = wide.rows.map((row) => row.sound);
	const hits = heard.map((take) => ({ row: takeRow(take, names, pads), cycle: Math.max(window.start, take.on) - window.from })).filter((hit) => hit.row !== undefined);
	if (!hits.length) return drums;
	return {
		...wide,
		rows: wide.rows.map((row, r) => {
			const mine = hits.filter((hit) => hit.row === r).map((hit) => stepAt(row, steps, hit.cycle));
			const next = withHits(overdub ? row : withVelocity({ ...row, hits: row.hits.map(() => 0) }, undefined), mine);
			// The hits it had before: nothing of it changed.
			if (next.hits.every((hit, step) => hit === row.hits[step])) return row;
			const { euclid: _euclid, ...plain } = next;
			return plain;
		}),
	};
}
