// What the Rack draws for superdough's smaller devices: a pulse and its sweep, a vibrato, noise and crackle, a wave
// held for some samples (`coarse`), a hit through the transient shaper, a wave moved in pitch (`stretch`), the DJ
// filter and the phaser's notch over the frequencies. The numbers are superdough 1.3.0's (synth.mjs, helpers.mjs,
// worklets.mjs), written again so the page can draw them: if upstream changes one, the picture is wrong, not the sound.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to soundPictures.test.ts first.

const TURN = 2 * Math.PI;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const over = (points: number, at: (t: number, i: number) => number) => Array.from({ length: points }, (_, i) => at(i / (points - 1), i));

/** A fixed noise, -1 to 1, the same for the same place: a picture must not jump at each redraw. */
function hiss(i: number): number {
	const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
	return (x - Math.floor(x)) * 2 - 1;
}

/** Two turns of a pulse that stays up for `width` of each. */
export function pulseWave(width: number, points = 129): number[] {
	return over(points, (t) => ((t * 2) % 1 < clamp(width, 0.01, 0.99) ? 1 : -1));
}

/** The narrowest and widest pulse the sweep reaches. */
export function pulseBounds(width: number, sweep: number): [number, number] {
	return [clamp(width - sweep / 2, 0.01, 0.99), clamp(width + sweep / 2, 0.01, 0.99)];
}

/** The width after `seconds` of a sweep: a triangle around the width written, between the two bounds. */
export function sweptWidth(width: number, sweep: number, rate: number, seconds: number): number {
	const turn = (((seconds * rate) % 1) + 1) % 1;
	const [narrow, wide] = pulseBounds(width, sweep);
	return narrow + (wide - narrow) * (turn < 0.5 ? turn * 2 : 2 - turn * 2);
}

/** The pitch over one second, in semitones off the note. */
export function vibratoWave(rate: number, depth: number, points = 257): number[] {
	return over(points, (t) => Math.sin(TURN * rate * t) * depth);
}

/** A sine with noise mixed in as superdough's dry and wet: the noise comes up to half, then the synth goes down. */
export function noisyWave(amount: number, points = 193): { dry: number[]; mixed: number[] } {
	const fade = (d: number) => (d < 0.5 ? 1 : 1 - (d - 0.5) / 0.5);
	const wet = clamp(amount, 0, 1);
	const dry = over(points, (t) => Math.sin(TURN * 2 * t));
	return { dry, mixed: dry.map((v, i) => v * fade(wet) + hiss(i) * fade(1 - wet) * (wet > 0 ? 1 : 0)) };
}

/** Where the clicks of a crackle are, as levels: the denser, the more. */
export function crackleWave(density: number, points = 193): number[] {
	return over(points, (_, i) => (Math.abs(hiss(i * 3)) < clamp(density, 0, 1) ? hiss(i * 7) : 0));
}

/** A sine whose samples are each held for `coarse` of them, out of `samples` in the picture. */
export function coarseWave(coarse: number, samples = 64): { before: number[]; after: number[] } {
	const hold = Math.max(1, Math.round(coarse));
	const before = over(samples, (t) => Math.sin(TURN * t));
	return { before, after: before.map((_, i) => before[i - (i % hold)] ?? 0) };
}

/** One millisecond of the shaper: the followers of the hit and of its body, and the gain they give. */
class Shaper {
	private hit = 0;
	private body = 0;
	private average = 1;

	private readonly attack: number;
	private readonly sustain: number;

	constructor(attack: number, sustain: number) {
		this.attack = attack;
		this.sustain = sustain;
	}

	next(level: number): number {
		const follow = (from: number, seconds: number) => from + (level - from) * (1 - Math.exp(-0.001 / seconds));
		this.hit = follow(this.hit, 0.003);
		this.body = follow(this.body, 0.08);
		// superdough's scaling at its default sensitivity 0.1 is 1.
		const peak = clamp((this.hit - this.body) / (this.body + 1e-6), -1.5, 1.5);
		const db = Math.max(0, peak) * this.attack * 18 + Math.max(0, -peak) * this.sustain * 36;
		const gain = clamp(10 ** (db / 20), 0, 8);
		this.average += (gain - this.average) * (1 - Math.exp(-0.001 / 0.2));
		return (level * gain) / this.average;
	}
}

/** A drum hit of 300 ms as its level, before and after the transient shaper, `attack` and `sustain` from -1 to 1. */
export function shapedHit(attack: number, sustain: number, points = 150): { before: number[]; after: number[] } {
	const shaper = new Shaper(clamp(attack, -1, 1), clamp(sustain, -1, 1));
	const level = (ms: number) => (ms < 2 ? ms / 2 : 0.55 * Math.exp(-(ms - 2) / 12) + 0.45 * Math.exp(-(ms - 2) / 90));
	const before = Array.from({ length: 300 }, (_, ms) => level(ms));
	const after = before.map((v) => shaper.next(v));
	const thin = (values: number[]) => over(points, (t) => values[Math.round(t * (values.length - 1))] ?? 0);
	return { before: thin(before), after: thin(after) };
}

/** A sine and the same sine at `factor` times its pitch, the length kept. */
export function stretchedWave(factor: number, points = 193): { before: number[]; after: number[] } {
	return { before: over(points, (t) => Math.sin(TURN * 3 * t)), after: over(points, (t) => Math.sin(TURN * 3 * Math.abs(factor) * t)) };
}

/** The frequencies of a response picture: 20 Hz to 20 kHz on a log scale. */
export function hertzAt(t: number): number {
	return 20 * 1000 ** t;
}

/** The DJ filter: what is left of each frequency (0 to 1), low-pass under the middle and high-pass over it. */
export function djfCurve(value: number, points = 129): { kind: 'off' | 'low' | 'high'; levels: number[] } {
	const v = clamp(value, 0, 1);
	const kind = v > 0.51 ? 'high' : v < 0.49 ? 'low' : 'off';
	const cutoff = Math.max(1, ((kind === 'high' ? (v - 0.5) * 2 : v * 2) * 11) ** 4);
	const low = (hz: number) => 1 / Math.sqrt(1 + (hz / cutoff) ** 4);
	const levels = over(points, (t) => {
		if (kind === 'off') return 1;
		return kind === 'low' ? low(hertzAt(t)) : Math.sqrt(1 - low(hertzAt(t)) ** 2);
	});
	return { kind, levels };
}

/** The phaser's notch over the frequencies, `cents` away from its center (which upstream sets 282 Hz over the one written). */
export function notchCurve(center: number, depth: number, cents = 0, points = 129): number[] {
	const q = 2 - clamp(depth * 2, 0, 1.9);
	const f0 = (center + 282) * 2 ** (cents / 1200);
	return over(points, (t) => {
		const hz = hertzAt(t);
		const width = (hz * f0) / q;
		const off = f0 * f0 - hz * hz;
		return Math.abs(off) / Math.sqrt(off * off + width * width);
	});
}
