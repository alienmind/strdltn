// The pump scope under each strip of the Faders (src/mixer/scopes.ts): a chain's level of the last frames as a line
// that scrolls from right to left. The geometry here, the drawing there.

/** The levels a pump scope keeps, newest last. At about 20 levels a second, 2.4 seconds. */
export const PUMP_HISTORY = 48;

export interface PumpPoint {
	x: number;
	y: number;
}

/**
 * Adds `level` at the end of `history`, in place, and drops the oldest past PUMP_HISTORY. In place: it runs for every
 * chain about 20 times a second, and a new array each time is garbage for the collector.
 */
export function pushLevel(history: number[], level: number): void {
	history.push(level);
	while (history.length > PUMP_HISTORY) history.shift();
}

/**
 * The points of the line in a box of `width` by `height`: the newest level at the right edge, one PUMP_HISTORY-th of
 * the width apart, 0 on the baseline `inset` above the bottom and 1 (or more) `inset` below the top. Fewer than two
 * levels give the flat line across the right end.
 */
export function pumpPoints(history: readonly number[], width: number, height: number, inset: number): PumpPoint[] {
	const levels = history.length > 1 ? history : [0, 0];
	const bottom = height - inset;
	return levels.map((level, i) => ({
		x: width - ((levels.length - 1 - i) / (PUMP_HISTORY - 1)) * width,
		y: bottom - Math.min(1, level) * (bottom - inset),
	}));
}
