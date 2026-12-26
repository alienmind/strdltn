// The Warp card: how superdough 1.3.0's wavetable oscillator bends the way it reads its wave (worklets.mjs,
// `_warpPhase`), written again so the page can draw the bend and a sine read through it. `brownian` wanders by a noise
// of upstream's own; the picture's wander is only alike.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to warp.test.ts first.

export const WARP_MODES = [
	'none', 'asym', 'mirror', 'bendp', 'bendm', 'bendmp', 'sync', 'quant', 'fold', 'pwm', 'orbit', 'spin', 'chaos', 'primes', 'binary', 'brownian',
	'reciprocal', 'wormhole', 'logistic', 'sigmoid', 'fractal', 'flip',
] as const;
export type WarpMode = (typeof WARP_MODES)[number];

const TURN = 2 * Math.PI;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const frac = (x: number) => x - Math.floor(x);
/** The steps an amount leaves: 2^max of them down to 2^min. */
const bits = (amount: number, min = 2, max = 12) => max + (min - max) * amount;
const steps = (amount: number, min = 2, max = 12) => Math.round(2 ** bits(amount, min, max));

function isPrime(n: number): boolean {
	if (n < 4) return n > 1;
	for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
	return true;
}

function reversed(index: number, width: number): number {
	let out = 0;
	for (let b = 0; b < width; b++) out = (out << 1) | ((index >> b) & 1);
	return out;
}

const asym = (p: number, a: number) => {
	const at = 0.01 + 0.99 * a;
	return p < at ? (0.5 * p) / at : 0.5 + (0.5 * (p - at)) / (1 - at || 1);
};
const bendp = (p: number, a: number) => p ** (1 + 3 * a);
const bendm = (p: number, a: number) => p ** (1 / (1 + 3 * a));

function primes(p: number, a: number): number {
	let n = steps(a, 3);
	while (!isPrime(n)) n++;
	return Math.floor(p * n) / n;
}

function binary(p: number, a: number): number {
	const width = Math.round(bits(a, 3));
	const n = 2 ** width;
	return reversed(Math.min(n - 1, Math.floor(p * n)), width) / n;
}

function wormhole(p: number, a: number): number {
	const gap = clamp(0.8 * a);
	const from = 0.5 * (1 - gap);
	const to = 0.5 * (1 + gap);
	if (p < from) return (p / from) * 0.5;
	return p > to ? 0.5 * (1 + (p - to) / (1 - to)) : 0.5;
}

function logistic(p: number, a: number): number {
	let x = p;
	for (let i = 0; i < 1 + Math.round(2 * a); i++) x = (3.6 + 0.4 * a) * x * (1 - x);
	return clamp(x);
}

function sigmoid(p: number, a: number): number {
	const k = 1 + 10 * a;
	const at = (x: number) => 1 / (1 + Math.exp(-k * x));
	return (at(p - 0.5) - at(-0.5)) / (at(0.5) - at(-0.5));
}

function pwm(p: number, a: number): number {
	const w = clamp(0.5 + 0.49 * (2 * a - 1));
	return p < w ? (p / w) * 0.5 : 0.5 + ((p - w) / (1 - w)) * 0.5;
}

function reciprocal(p: number, a: number): number {
	const g = 2 + 4 * a;
	return clamp((p * g) / (p + (1 - p) * g));
}

const MODES: Record<WarpMode, (phase: number, amount: number) => number> = {
	none: (p) => p,
	asym,
	mirror: (p, a) => 1 - Math.abs(2 * asym(p, a) - 1),
	bendp,
	bendm,
	bendmp: (p, a) => (a < 0.5 ? bendp(p, 1 - 2 * a) : bendm(p, 2 * a - 1)),
	sync: (p, a) => (p * 16 ** (a ** 2)) % 1,
	quant: (p, a) => Math.floor(p * steps(a)) / steps(a),
	fold: (p, a) => Math.abs(frac((1 + Math.max(1, Math.round(7 * a))) * p) - 0.5) * 2,
	pwm,
	orbit: (p, a) => frac(p + 0.5 * a * Math.sin(TURN * 3 * p)),
	spin: (p, a) => frac(p + 0.5 * a * Math.sin(TURN * steps(a, 1, 6) * p)),
	chaos: (p, a) => clamp((1 - a) * p + a * (3.7 + 0.3 * a) * p * (1 - p)),
	primes,
	binary,
	brownian: (p, a) => frac(p + 0.25 * a * 0.4 * (Math.sin(23 * p) + Math.sin(61 * p + 1) + Math.sin(127 * p + 2) / 2)),
	reciprocal,
	wormhole,
	logistic,
	sigmoid,
	fractal: (p, a) => frac(p + 0.5 * a * Math.sin(TURN * p)),
	// The sample is turned over, not the phase: warpedSine does it.
	flip: (p) => p,
};

/** The mode a written value names, in any case; anything else is none, as superdough reads it. */
export function warpMode(written: string | undefined): WarpMode {
	const name = (written ?? '').trim().replace(/^["'`]|["'`]$/g, '').toLowerCase();
	return (WARP_MODES as readonly string[]).includes(name) ? (name as WarpMode) : 'none';
}

/** Where the oscillator reads its wave (0 to 1) at each place of a turn. */
export function warpCurve(mode: WarpMode, amount: number, points = 129): number[] {
	return Array.from({ length: points }, (_, i) => clamp(MODES[mode](Math.min(0.999999, i / (points - 1)), clamp(amount))));
}

/** One turn of a sine read through the warp: what the bend does to a plain wave. */
export function warpedSine(mode: WarpMode, amount: number, points = 129): number[] {
	return warpCurve(mode, amount, points).map((p, i) => Math.sin(TURN * p) * (mode === 'flip' && i / (points - 1) < amount ? -1 : 1));
}
