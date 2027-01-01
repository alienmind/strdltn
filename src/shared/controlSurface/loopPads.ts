// The loop of a drum sound at the bottom right of the pads, as on a Push: 16 pads of 4 steps each, row after row from the top
// left, so the whole of them is the longest row the Sequence takes. They set how long the row is and which of its steps
// the pads above show.
import { MAX_LENGTH } from '../stepRows.ts';
import type { SurfaceSteps } from './notePads.ts';
import type { LightColor } from './model.ts';

const SIDE = 4;
/** The steps of one pad. */
export const LOOP_STEPS = MAX_LENGTH / (SIDE * SIDE);
/** With no row yet: a cycle of sixteenths to put the first hit in. */
export const NEW_STEPS = 16;
/** The steps the four rows over the Drum Rack show at a time. */
export const PAGE_STEPS = 32;

interface Grid {
	columns: number;
	rows: number;
}

/** The pad of the loop under a pad of the surface; undefined: none, as on a surface without rows for the steps. */
export function loopPadAt(column: number, row: number, { columns, rows }: Grid): number | undefined {
	const [x, y] = [column - (columns - SIDE), row - (rows - SIDE)];
	return columns >= 2 * SIDE && rows >= 2 * SIDE && x >= 0 && y >= 0 ? y * SIDE + x : undefined;
}

export const stepPages = ({ hits }: Pick<SurfaceSteps, 'hits'>): number => Math.max(1, Math.ceil(hits.length / PAGE_STEPS));

/**
 * What a tap on loop pad `pad` does. Inside the loop it shows those steps, past its end the loop goes on to there. While
 * another pad is held the loop ends with this one, and with Delete it ends before it.
 */
export function loopTap({ hits }: Pick<SurfaceSteps, 'hits'>, pad: number, hand: { other: boolean; cut: boolean }): { length: number } | { page: number } {
	const start = pad * LOOP_STEPS;
	if (hand.cut) return { length: Math.max(LOOP_STEPS, start) };
	if (hand.other || start >= hits.length) return { length: start + LOOP_STEPS };
	return { page: Math.floor(start / PAGE_STEPS) };
}

const WHITE = '#ffffff';
const GREEN = '#00ff00';

/** The steps in sight bright, the rest of the loop low, green where it plays. `now`: the step that plays. */
export function loopLight({ hits }: Pick<SurfaceSteps, 'hits'>, pad: number, page: number, now: number, color: string = WHITE): LightColor {
	const start = pad * LOOP_STEPS;
	if (start >= (hits.length || NEW_STEPS)) return undefined;
	if (now >= start && now < start + LOOP_STEPS) return { hex: GREEN };
	return { hex: color, ...(Math.floor(start / PAGE_STEPS) === page ? {} : { dim: true }) };
}
