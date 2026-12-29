// The notes of a part as they sound, for the devices that light up with them (the pads of the Drum Rack, the steps of
// the Sequence). The engine sends a note when it hands it to the audio, some tens of milliseconds before it is heard, with
// the time that is left: the page waits that long, so the light and the sound come together.
import { drumBase } from '../gmDrums.ts';
import type { SequenceRow } from './drums.ts';

export interface PartHit {
	sound: string;
	/** The cycle of the song the note starts at, with its fraction. */
	cycle: number;
	/** Milliseconds from now until it is heard. */
	wait: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';
/** Steps a note may start before its place and still count as in it: a third of a cycle is not a whole binary number. */
const EARLY = 0.01;

export function isPartHit(value: unknown): value is PartHit {
	return isRecord(value) && typeof value.sound === 'string' && Number.isFinite(value.cycle) && Number.isFinite(value.wait);
}

/** The hit of a note on its way to the audio; none for a note with no sound name. */
export function partHit(value: unknown, cycle: number, wait: number): PartHit | undefined {
	if (!isRecord(value) || typeof value.s !== 'string' || !Number.isFinite(cycle)) return undefined;
	return { sound: value.s, cycle, wait: Math.max(0, Math.round(wait)) };
}

/** Whether a pad or a row named `name` (`bd`, `bd:3`) is the one that plays `hit`. */
export function playsHit(name: string, hit: PartHit): boolean {
	return drumBase(name) === drumBase(hit.sound);
}

/**
 * The step of `row` that plays `hit`, when it can be told: a row that goes back and forth or at random says no step, nor
 * does a note that falls on an empty one (a function after the string moved it).
 */
export function hitStep(row: SequenceRow, steps: number, hit: PartHit): number | undefined {
	if (!playsHit(row.sound, hit)) return undefined;
	const step = stepAt(row, steps, hit.cycle);
	return step !== undefined && (row.hits[step] ?? 0) > 0 ? step : undefined;
}

/** The step of `row` at `cycle` of the song, for the playhead; none for a row that goes back and forth or at random. */
export function stepAt(row: SequenceRow, steps: number, cycle: number): number | undefined {
	const length = row.hits.length;
	if (row.dir || !length) return undefined;
	return ((Math.floor(cycle * (row.rate ?? steps) + EARLY) % length) + length) % length;
}
