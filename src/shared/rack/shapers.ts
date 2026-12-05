// The Shape and crush cards as pictures: what superdough 1.3.0's `shape` waveshaper and `crush` bit crusher do to a
// sample (worklets.mjs, ShapeProcessor and CrushProcessor), written again so the page can draw them. If upstream
// changes them, the picture is wrong, not the sound.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to shapers.test.ts first.

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** One sample through `shape`: amount 0 to 1 (1 held just under), the volume after it held to 0.001..1. */
export function shaped(x: number, amount: number, volume = 1): number {
	const s = amount < 1 ? amount : 1 - 4e-10;
	const k = (2 * s) / (1 - s);
	return (((1 + k) * x) / (1 + k * Math.abs(x))) * clamp(volume, 0.001, 1);
}

/** The output for each input from -1 to 1, `points` of them: the Shape card's transfer curve. */
export function shapeCurve(amount: number, volume = 1, points = 65): number[] {
	return Array.from({ length: points }, (_, i) => shaped(-1 + (2 * i) / (points - 1), amount, volume));
}

/** One sample through `crush`: rounded to the steps of `bits` bits (at least 1), as superdough does. */
export function crushed(x: number, bits: number): number {
	const steps = 2 ** (Math.max(1, bits) - 1);
	return Math.round(x * steps) / steps;
}

/** One turn of a sine, `points` samples, before and after `crush`. */
export function crushWave(bits: number, points = 129): { before: number[]; after: number[] } {
	const before = Array.from({ length: points }, (_, i) => Math.sin((2 * Math.PI * i) / (points - 1)));
	return { before, after: before.map((x) => crushed(x, bits)) };
}

