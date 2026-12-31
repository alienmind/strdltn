// How far one notch of the wheel or a few pixels of a drag move a number that has no range of its own, as in the LFO drawer.

/** Numbers on a drag, in pixels per step. */
export const DRAG_STEP_PX = 4;

/** A step that fits what is set: about a fiftieth of `size`, as 1, 2 or 5 of a power of ten. */
export function stepFor(size: number): number {
	const rough = Math.abs(size) / 50;
	if (!(rough > 0) || !Number.isFinite(rough)) return 0.01;
	const power = 10 ** Math.floor(Math.log10(rough));
	const share = rough / power;
	return tidy(power * (share >= 5 ? 5 : share >= 2 ? 2 : 1));
}

/** `value` moved by `count` steps, on the grid of the step, not under `min`. */
export function moveNumber(value: number, step: number, count: number, min = -Infinity): number {
	return Math.max(min, tidy((Math.round(value / step) + count) * step));
}

/** A cycle count: whole ones from 1 on. Under 1 each step is half or double, as a wave is .fast(2), .fast(4). Fine: tenths. */
export function movePeriod(value: number, count: number, fine: boolean, min: number): number {
	let period = value;
	for (let i = Math.abs(count); i > 0; i--) {
		if (fine) period = moveNumber(period, 0.1, Math.sign(count), Math.min(value, 0.1));
		else if (count > 0) period = period < 1 ? Math.min(1, period * 2) : Math.floor(period) + 1;
		else period = period <= 1 ? period / 2 : Math.max(1, Math.ceil(period) - 1);
	}
	return Math.max(min, tidy(period));
}

/** Without the tail a sum of floats leaves (0.30000000000000004). */
const tidy = (n: number) => Number(n.toPrecision(10));
