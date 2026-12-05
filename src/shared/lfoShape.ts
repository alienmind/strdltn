// The waves of the LFO drawer and how they are written, without the parser: the Faders
// view's page draws the preview with these and must not bundle acorn for it. The edits of
// the code are in lfo.ts.

/** Strudel's continuous signals from 0 to 1, as `signal.mjs` of @strudel/core 1.2.6 defines them. */
export const LFO_SHAPES = ['sine', 'tri', 'saw', 'isaw', 'square', 'perlin', 'rand'] as const;
export type LfoShape = (typeof LFO_SHAPES)[number];

export interface Lfo {
	shape: LfoShape;
	/** Cycles per turn of the wave: 4 is `.slow(4)`, 0.25 is `.fast(4)`, 1 is neither. */
	period: number;
	min: number;
	max: number;
}

const round = (n: number) => String(Number(n.toFixed(4)));

/** `sine.slow(4).range(0.2, 0.8)`. */
export function lfoExpression(lfo: Lfo): string {
	const period = lfo.period > 0 ? lfo.period : 1;
	const rate = Math.abs(period - 1) < 1e-9 ? '' : period > 1 ? `.slow(${round(period)})` : `.fast(${round(1 / period)})`;
	return `${lfo.shape}${rate}.range(${round(lfo.min)}, ${round(lfo.max)})`;
}

/** A hash of an integer to 0..1, the same for the same integer. For the preview of rand and perlin. */
function noise(n: number): number {
	let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
	x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
	return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * The wave at time `t` in turns (cycle / period), 0 to 1, as `signal.mjs` defines it:
 * `tri` is `fastcat(saw, isaw)`, `square` is `floor((t * 2) % 2)`. `rand` and `perlin` are
 * only alike: upstream seeds them with the song, the preview draws a fixed noise.
 */
export function shapeAt(shape: LfoShape, t: number): number {
	const f = ((t % 1) + 1) % 1;
	switch (shape) {
		case 'sine':
			return (Math.sin(Math.PI * 2 * t) + 1) / 2;
		case 'saw':
			return f;
		case 'isaw':
			return 1 - f;
		case 'tri':
			return f < 0.5 ? f * 2 : 2 - f * 2;
		case 'square':
			return Math.floor((((t * 2) % 2) + 2) % 2);
		case 'rand':
			return noise(Math.floor(t * 64));
		case 'perlin': {
			const i = Math.floor(t);
			const x = t - i;
			const smooth = 6 * x ** 5 - 15 * x ** 4 + 10 * x ** 3;
			return noise(i) + smooth * (noise(i + 1) - noise(i));
		}
	}
}

/** The value the LFO gives at a cycle of the song. */
export function lfoValue(lfo: Lfo, cycle: number): number {
	return lfo.min + (lfo.max - lfo.min) * shapeAt(lfo.shape, cycle / (lfo.period > 0 ? lfo.period : 1));
}
