// The loop of a drum sound at the bottom right of the pads, as on a Push: each pad is a page of two rows of steps, so a bar
// while a step is a sixteenth and two bars while it is an eighth. They set how long the row is and which of its steps the
// pads above show. A row of Strudel starts at its first step, so the loop does too: on a Push it can start at any page.
import { MAX_LENGTH } from '../stepRows.ts';
import { headColor, type SurfaceSteps } from './notePads.ts';
import { inRow } from './stepPages.ts';
import type { LightColor } from './model.ts';

const SIDE = 4;
/** The rows of steps of one pad. */
const PAGE_ROWS = 2;
/** A second tap on the same pad this soon, in seconds, sets the loop. */
export const DOUBLE_TAP = 0.3;
/** With no row yet: a cycle of sixteenths to put the first hit in. */
export const NEW_STEPS = 16;

interface Grid {
	columns: number;
	rows: number;
}

/** The pad of the loop under a pad of the surface; undefined: none, as on a surface without rows for the steps. */
export function loopPadAt(column: number, row: number, { columns, rows }: Grid): number | undefined {
	const [x, y] = [column - (columns - SIDE), row - (rows - SIDE)];
	return columns >= 2 * SIDE && rows >= 2 * SIDE && x >= 0 && y >= 0 ? y * SIDE + x : undefined;
}

/** The steps of one pad of the loop. */
export const loopSteps = ({ rate }: Pick<SurfaceSteps, 'rate'>, columns: number): number => PAGE_ROWS * inRow(rate, columns);

/**
 * What a tap on loop pad `pad` does, each pad `each` steps long. Inside the loop it shows those steps (`size` in sight at
 * a time), past its end the loop goes on to there. A double tap, or a tap while another pad is held, ends the loop with
 * this one, and Delete ends it before this one. Undefined: a row is never that long.
 */
export function loopTap({ hits }: Pick<SurfaceSteps, 'hits'>, pad: number, { size, each }: { size: number; each: number }, hand: { end: boolean; cut: boolean }): { length: number } | { page: number } | undefined {
	const start = pad * each;
	if (start + each > MAX_LENGTH) return undefined;
	if (hand.cut) return { length: Math.max(each, start) };
	if (hand.end || start >= (hits.length || NEW_STEPS)) return { length: start + each };
	return { page: Math.floor(start / size) };
}

const WHITE = '#ffffff';

/** The steps in sight bright, the rest of the loop low, green where it plays. `now`: the step that plays. */
export function loopLight({ hits, ...head }: Pick<SurfaceSteps, 'hits' | 'recording'>, pad: number, shown: { page: number; size: number; each: number }, now: number, color: string = WHITE): LightColor {
	const start = pad * shown.each;
	if (start >= (hits.length || NEW_STEPS)) return undefined;
	if (now >= start && now < start + shown.each) return { hex: headColor(head) };
	return { hex: color, ...(Math.floor(start / shown.size) === shown.page ? {} : { dim: true }) };
}
