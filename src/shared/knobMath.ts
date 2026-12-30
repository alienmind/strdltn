// Where a value sits on a rotary knob and how a hand moves it: the arithmetic of every knob of the pages (src/ui/knob.ts),
// kept here without the DOM so it can be tested. A knob's range is continuous, on a log scale, snapped to a step, or a
// list of allowed values.

export interface KnobRange {
	min: number;
	max: number;
	/** A frequency: equal turns multiply the value. Needs `min > 0`. */
	log?: boolean;
	/** Values are snapped to `min + n * step`. */
	step?: number;
	/** The only values the knob takes, in order. `min` and `max` are then ignored. */
	values?: readonly number[];
}

/** A firmware's range may run backwards (`min` above `max`); the knob always turns from the lower to the higher end. */
function ends(range: KnobRange): { lo: number; hi: number } {
	return { lo: Math.min(range.min, range.max), hi: Math.max(range.min, range.max) };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function nearestIndex(values: readonly number[], value: number): number {
	let best = 0;
	values.forEach((v, i) => {
		if (Math.abs(v - value) < Math.abs((values[best] ?? v) - value)) best = i;
	});
	return best;
}

/** Where `value` sits on the arc, 0 to 1. */
export function toNorm(range: KnobRange, value: number): number {
	if (range.values) return range.values.length > 1 ? nearestIndex(range.values, value) / (range.values.length - 1) : 0;
	const { lo, hi } = ends(range);
	if (range.log && lo > 0) return clamp01(Math.log(Math.max(lo, value) / lo) / Math.log(hi / lo));
	return clamp01((value - lo) / (hi - lo || 1));
}

/** The value at `norm` (0 to 1) of the arc, snapped to the range's step or list. */
export function fromNorm(range: KnobRange, norm: number): number {
	const n = clamp01(norm);
	if (range.values) return range.values[Math.round(n * (range.values.length - 1))] ?? range.min;
	const { lo, hi } = ends(range);
	const value = range.log && lo > 0 ? lo * Math.pow(hi / lo, n) : lo + n * (hi - lo);
	return snap(range, value);
}

/** `value` kept inside the range and on its step. */
export function snap(range: KnobRange, value: number): number {
	if (range.values) return range.values[nearestIndex(range.values, value)] ?? range.min;
	const { lo, hi } = ends(range);
	let v = Math.max(lo, Math.min(hi, value));
	if (range.step && range.step > 0) v = Math.max(lo, Math.min(hi, lo + Math.round((v - lo) / range.step) * range.step));
	return v;
}

/** Where the arc starts: 0 at the low end, or the place of zero for a range that crosses it (pan, detune). */
export function originNorm(range: KnobRange): number {
	const { lo, hi } = ends(range);
	return !range.values && !range.log && lo < 0 && hi > 0 ? toNorm(range, 0) : 0;
}

/** Pixels of vertical drag for the whole arc: a list moves one value per 8 pixels, the rest the whole range in 140. */
export function dragPixels(range: KnobRange): number {
	return range.values ? Math.max(8, 8 * (range.values.length - 1)) : 140;
}

/** A finger is coarser than a mouse, so the whole arc takes this much more of its way. */
const FINGER_WAY = 1.6;
/** Past this many pixels beside the knob a finger turns it finely. */
const FINE_ASIDE = 70;

/**
 * How far a finger turns the knob, as a share of the arc, when it goes `up` pixels while it is `aside` pixels to the left
 * or right of where it began.
 */
export function fingerTurn(range: KnobRange, up: number, aside: number): number {
	const way = range.values ? Math.max(dragPixels(range), 24 * (range.values.length - 1)) : dragPixels(range) * FINGER_WAY;
	return (up / way) * (Math.abs(aside) > FINE_ASIDE ? fineFactor(range) * 2 : 1);
}

/** How much Shift slows a drag. A list still has to reach its next value, so it slows less. */
export function fineFactor(range: KnobRange): number {
	return range.values ? 1 / 3 : 0.1;
}

/**
 * One notch of the wheel or one arrow key, up (`direction` 1) or down (-1). A list or a coarse step moves to the next
 * value; anything else moves `share` of the arc (finer with Shift).
 */
export function nudge(range: KnobRange, value: number, direction: 1 | -1, share: number): number {
	if (range.values) {
		const index = Math.max(0, Math.min(range.values.length - 1, nearestIndex(range.values, value) + direction));
		return range.values[index] ?? value;
	}
	const { lo, hi } = ends(range);
	if (range.step && (hi - lo) / range.step <= 128) return snap(range, value + direction * range.step);
	return fromNorm(range, toNorm(range, value) + direction * share);
}
