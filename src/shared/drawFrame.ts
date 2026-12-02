// One frame of a painter of `Pattern.draw`, as upstream's draw.mjs (@strudel/draw 1.2.6) does it: the haps kept from
// earlier frames that are still within `lookbehind`, and the haps with an onset since the last frame, queried at most
// `MAX_GAP` cycles back (a page whose frames were throttled does not query a long span at once). The loop that calls
// it is src/webview/drawClock.ts.

/** How far back a frame queries at most, in cycles. */
export const MAX_GAP = 0.1;

export interface FrameHap {
	hasOnset(): boolean;
	isInNearPast(margin: number, time: number): boolean;
	isInFuture(time: number): boolean;
}

export interface FrameStep<H> {
	haps: H[];
	/** The end of this frame's query: where the next frame begins. */
	last: number;
	/** The time the painter is told is "now". */
	target: number;
}

/** The haps a painter draws at `now`, from what it `kept`, and the span of the pattern queried for this frame. */
export function frameStep<H extends FrameHap>(kept: readonly H[], now: number, last: number | undefined, window: { lookahead: number; lookbehind: number }, query: (begin: number, end: number) => H[]): FrameStep<H> {
	const target = now + window.lookahead;
	const begin = Math.max(last ?? target, target - MAX_GAP);
	const fresh = query(begin, target).filter((hap) => hap.hasOnset());
	return { haps: kept.filter((hap) => hap.isInNearPast(window.lookbehind, now)).concat(fresh), last: target, target };
}

/** When a painter is drawn again by a new evaluation: the haps it keeps, those not after `start`. */
export function keptAtStart<H extends FrameHap>(kept: readonly H[], start: number): H[] {
	return kept.filter((hap) => !hap.isInFuture(start));
}
