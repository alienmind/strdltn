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

/** The frame rates the visuals can be capped at (`strdltn.visuals.frameRate`). 60 draws on every display frame. */
export const FRAME_RATES = [60, 30, 15] as const;

/** A setting's value as one of FRAME_RATES; anything else draws on every frame. */
export function frameRateOf(value: unknown): number {
	return FRAME_RATES.find((rate) => rate === value) ?? 60;
}

/**
 * Whether a display frame at `time` (ms) draws, when the last one drew at `last` and the visuals are capped at `fps`.
 * At 60 or more every frame draws. The 2 ms margin keeps a cap of 30 on a 60 Hz display from falling to 20 when a frame
 * comes a little early.
 */
export function frameDue(time: number, last: number | undefined, fps: number): boolean {
	if (fps >= 60 || last === undefined) return true;
	return time - last >= 1000 / fps - 2;
}

/** A hap with the start of its whole event, which says when it is due. */
export interface AheadHap extends FrameHap {
	whole?: { begin: { valueOf(): number } };
}

/**
 * How far ahead the visuals query a pattern, in cycles: one query a quarter cycle instead of one a frame. A value read
 * at query time (a `slider`, MIDI in, the mouse) reaches the painters up to this much early, which a picture can bear.
 */
export const QUERY_CHUNK = 0.25;

/**
 * The onset haps of a pattern, queried `chunk` cycles ahead and handed out as the frames reach them. A query per frame
 * would be about 60 a second per painter, and most of a drawing page's time goes into them (measured: script time of
 * the engine page 75% with a query per frame, 41% with this). A new pattern, a jump past what was fetched or
 * time going back (a seek) starts over.
 */
export class AheadQuery<H extends AheadHap> {
	private ahead: H[] = [];
	private fetched = Number.NEGATIVE_INFINITY;
	private source: unknown;
	private lastEnd = Number.NEGATIVE_INFINITY;
	private readonly chunk: number;

	constructor(chunk = QUERY_CHUNK) {
		this.chunk = chunk;
	}

	/** The onset haps of `source` whose whole begins in [begin, end), as `query(begin, end)` would give them. */
	take(source: unknown, query: (begin: number, end: number) => H[], begin: number, end: number): H[] {
		const back = end < this.lastEnd - 1e-6;
		this.lastEnd = end;
		if (source !== this.source || begin > this.fetched || back) {
			this.source = source;
			this.ahead = [];
			// A caller's `begin` still holds the old position after a jump back (it is the end of its last frame): from
			// there nothing would come until time reached it again.
			this.fetched = Math.min(begin, end);
		}
		if (end > this.fetched) {
			const to = end + this.chunk;
			this.ahead = this.ahead.concat(query(this.fetched, to).filter((hap) => hap.hasOnset()));
			this.fetched = to;
		}
		const due: H[] = [];
		const rest: H[] = [];
		for (const hap of this.ahead) (startOf(hap) < end ? due : rest).push(hap);
		this.ahead = rest;
		return due.filter((hap) => startOf(hap) >= begin);
	}
}

const startOf = (hap: AheadHap): number => Number(hap.whole?.begin.valueOf() ?? 0);
