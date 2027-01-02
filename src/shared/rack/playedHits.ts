// Hits of a hand written into a drum pattern while it plays on, as the overdub of a Push does: each goes to the nearest step of
// the record grid, in the row of its sound.
import { rowOfPad, stepAt } from '../padTaps.ts';
import { MAX_LENGTH, rowRate, setLength } from '../stepRows.ts';
import type { Drums } from '../steps.ts';
import { velocityAt, writtenVelocity } from '../stepVelocity.ts';
import { cellsOf, editCell } from './gridRows.ts';

/** A hit, in cycles since the first step of the clip. */
export interface PlayedHit {
	sound: string;
	cycle: number;
	/** 0 to 1. Missing: full. */
	velocity?: number;
}

export const onGrid = (cycle: number, grid: number): number => Math.round(cycle * grid) / grid;

/** The cycles the clip lasts: its longest row. A new row is as long, so a hit in the second bar stays in that bar. */
function clipCycles({ rows, steps }: Drums): number {
	return Math.max(1, ...rows.map((row) => Math.ceil(row.hits.length / rowRate(row, steps) - 1e-9)));
}

function withRow(drums: Drums, sound: string, fresh: number | undefined): Drums {
	if (rowOfPad(drums.rows.map((row) => row.sound), sound) >= 0) return drums;
	const length = Math.min(MAX_LENGTH, fresh ?? clipCycles(drums) * drums.steps);
	const wide = { ...drums, rows: [...drums.rows, { sound, hits: new Array<number>(drums.steps).fill(0) }] };
	return length === drums.steps ? wide : setLength(wide, wide.rows.length - 1, length);
}

function withHit(drums: Drums, { sound, cycle, velocity = 1 }: PlayedHit, grid: number): Drums {
	const row = rowOfPad(drums.rows.map((one) => one.sound), sound);
	const own = drums.rows[row];
	if (!own) return drums;
	// A row finer than the grid keeps its own steps: the hits between those of the grid are not the hand's.
	const shown = rowRate(own, drums.steps) % grid ? cellsOf(own, drums.steps, grid) : cellsOf(own, drums.steps, undefined);
	const step = stepAt({ ...own, ...shown }, drums.steps, onGrid(cycle, grid));
	// As on a Push, a hit on one that is there is played as the new one.
	if ((shown.hits[step] ?? 0) > 0 && velocityAt(shown, step) === writtenVelocity(velocity)) return drums;
	return editCell(drums, row, step, shown.rate, (now) => ({ hit: now.hit || 1, velocity })) ?? drums;
}

/** `grid`: steps of a cycle. `fresh`: the steps of a new row, when the clip has no row yet that says how long it is. */
export function withPlayed(drums: Drums, hits: readonly PlayedHit[], grid: number, fresh?: number): Drums {
	return hits.reduce((now, hit) => withHit(withRow(now, hit.sound, fresh), hit, grid), drums);
}
