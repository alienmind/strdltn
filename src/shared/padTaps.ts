// The pads of a drum part played by hand. A tap sounds and is remembered; nothing is written until the hand asks for it
// (the button with the red arrow, as Capture in Live): then the last bar tapped goes into the pattern. Pure: the host
// (src/extension/padTaps.ts) keeps the taps and writes the edit. See "Pads played by hand" in doc/ARCHITECTURE.md.
import { drumBase } from './gmDrums.ts';
import { mod } from './mini.ts';
import { playedStep, rowRate } from './stepRows.ts';
import { velocityAt, withVelocity } from './stepVelocity.ts';
import type { DrumRow, Drums } from './steps.ts';

/** A pad as the Drum Rack and the clip window draw it. */
export interface PadView {
	sound: string;
	/** The MIDI note that plays it. */
	note?: number;
	/** The pattern has a row for it. */
	used: boolean;
}

/** A moment a hand played. */
export interface Tap {
	/** Milliseconds. */
	at: number;
	/** The song's cycle heard at that moment; none while the song is stopped. */
	cycle?: number;
	/** When a key was let go. */
	off?: number;
}

export interface PadTap extends Tap {
	sound: string;
	/** 0 to 1. Missing: full. */
	velocity?: number;
}

/** A hit of the bar tapped: where it falls, in cycles. Its whole part only counts for a row with a length of its own. */
export interface PadHit {
	sound: string;
	cycle: number;
	velocity?: number;
}

/** A pause this long, in milliseconds, ends what was tapped with the song stopped. */
const PAUSE_MS = 2500;
/** How far the tempo of the hand may be from the song's with the song stopped: a factor of 1.5 either way. */
const TEMPO_RANGE = Math.log2(1.5);
const TEMPO_TRIES = 120;
/** What an octave away from the song's tempo costs, in squared steps: a steady hand that is 10% fast is read as steady. */
const TEMPO_COST = 0.3;
/** What a tap beside the beat costs, in the same measure: on the half of a beat, and anywhere else. Four even taps are four beats. */
const OFF_BEAT = { half: 0.02, other: 0.04 };
const EPS = 1e-9;

/** The taps at the end that belong together: all with the song playing and moving on, or all without it and no long pause. */
export function lastRun<T extends Tap>(taps: readonly T[]): T[] {
	const run: T[] = [];
	for (let i = taps.length - 1; i >= 0; i--) {
		const tap = taps[i]!;
		const next = run[0];
		if (next) {
			if ((tap.cycle === undefined) !== (next.cycle === undefined)) break;
			// The song went back: a loop, a jump, another start.
			if (tap.cycle !== undefined && next.cycle !== undefined && tap.cycle > next.cycle + EPS) break;
			if (tap.cycle === undefined && next.at - (tap.off ?? tap.at) > PAUSE_MS) break;
		}
		run.unshift(tap);
	}
	return run;
}

function offBeat(step: number, steps: number): number {
	const halves = (step / steps) * 8;
	return !Number.isInteger(halves) ? OFF_BEAT.other : halves % 2 ? OFF_BEAT.half : 0;
}

/**
 * How long the hand's bar is, in milliseconds. With no song to play to, a hand keeps a tempo near the song's and not the
 * same: of the lengths around the song's, the one that puts the taps nearest to the steps, those of the beats first.
 */
export function tappedBar(taps: readonly Tap[], songBar: number, steps: number): number {
	const first = taps[0]?.at ?? 0;
	let best = songBar;
	let least = Infinity;
	for (let i = -TEMPO_TRIES; i <= TEMPO_TRIES; i++) {
		const octaves = (i / TEMPO_TRIES) * TEMPO_RANGE;
		const bar = songBar * 2 ** octaves;
		let off = 0;
		for (const tap of taps) {
			const step = ((tap.at - first) / bar) * steps;
			off += (step - Math.round(step)) ** 2 + offBeat(Math.round(step), steps);
		}
		const cost = off / taps.length + TEMPO_COST * octaves ** 2;
		if (cost < least) [best, least] = [bar, cost];
	}
	return best;
}

/**
 * The last bar of the taps. With the song playing each hit is where it was heard; with the song stopped the first tap is
 * the first step, and the bar is as long as the hand's (`tappedBar`). `cps`: the song's cycles a second.
 */
export function tappedHits(taps: readonly PadTap[], { steps, cps }: { steps: number; cps: number }): PadHit[] {
	const run = lastRun(taps);
	const first = run[0];
	if (!first) return [];
	const bar = first.cycle === undefined ? tappedBar(run, 1000 / cps, steps) : 1;
	const hits = run.map(({ sound, at, cycle, velocity }) => ({ sound, cycle: cycle ?? (at - first.at) / bar, ...(velocity === undefined ? {} : { velocity }) }));
	const last = hits.at(-1)?.cycle ?? 0;
	return hits.filter((hit) => hit.cycle > last - 1 + EPS);
}

/** The step of `row` nearest to `cycle`, also for a row with a length, a rate or a direction of its own. */
export function stepAt(row: DrumRow, steps: number, cycle: number): number {
	const rate = rowRate(row, steps);
	const step = Math.round(cycle * rate);
	return playedStep(row, steps, step / rate) ?? mod(step, row.hits.length || steps);
}

/** The row that plays pad `sound`: `bd:3` and `tr909_bd` are rows of the pad `bd`. -1: none. */
export function rowOfPad(rows: readonly string[], sound: string): number {
	const base = drumBase(sound);
	return rows.findIndex((row) => drumBase(row) === base);
}

/** The drums with an empty row for every sound that has none. */
export function withRowsFor(drums: Drums, sounds: readonly string[]): Drums {
	const rows = [...drums.rows];
	for (const sound of sounds) {
		if (rowOfPad(rows.map((row) => row.sound), sound) < 0) rows.push({ sound, hits: new Array<number>(drums.steps).fill(0) });
	}
	return rows.length === drums.rows.length ? drums : { ...drums, rows };
}

/** The row with hits on `steps` too; a row that changed is no Euclid ring any more, as after an edit by hand. */
export function withHits(row: DrumRow, steps: readonly number[]): DrumRow {
	const hits = row.hits.map((hit, step) => (steps.includes(step) ? 1 : hit));
	if (hits.every((hit, step) => hit === row.hits[step])) return row;
	const { euclid: _euclid, ...plain } = row;
	return { ...plain, hits };
}

/** The pattern with what was tapped added to it. The same object when every hit was there already. */
export function addHits(drums: Drums, hits: readonly PadHit[]): Drums {
	const wide = withRowsFor(drums, hits.map((hit) => hit.sound));
	const names = wide.rows.map((row) => row.sound);
	const rows = wide.rows.map((row, r) => {
		const mine = hits.filter((hit) => rowOfPad(names, hit.sound) === r).map((hit) => ({ step: stepAt(row, drums.steps, hit.cycle), velocity: hit.velocity ?? 1 }));
		const next = withHits(row, mine.map(({ step }) => step));
		const played = (step: number) => mine.find((hit) => hit.step === step && !row.hits[step])?.velocity;
		return mine.some(({ velocity }) => velocity < 1) ? withVelocity(next, next.hits.map((_, step) => played(step) ?? velocityAt(row, step))) : next;
	});
	return rows.length === drums.rows.length && rows.every((row, r) => row === drums.rows[r]) ? drums : { ...wide, rows };
}
