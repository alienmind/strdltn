// The wave of a sound superdough makes itself, two turns of it, and its harmonics, for the picture on the Sound card: its
// synths and its noises. A sampled sound has none here: the card draws its file.
import { pulseWave } from './soundPictures.ts';

const saw = (t: number) => 2 * (t % 1) - 1;
/** A noise that is the same on every draw. */
const noise = (i: number) => {
	const x = Math.sin(i * 127.1 + 3.7) * 43758.5453;
	return 2 * (x - Math.floor(x)) - 1;
};
/** `noise` smoothed by a one-pole low-pass, louder as it gets duller: near pink at .5, near brown at .9. */
function dullNoise(points: number, keep: number): number[] {
	let last = 0;
	const values = Array.from({ length: points }, (_, i) => (last = keep * last + (1 - keep) * noise(i)));
	const peak = Math.max(1e-9, ...values.map(Math.abs));
	return values.map((v) => (v / peak) * 0.95);
}

const wave = (points: number, at: (t: number) => number) => Array.from({ length: points }, (_, i) => at((2 * i) / (points - 1)));

/** The saws of a supersaw: each a little off in pitch and at its own place in its turn. */
const SAWS = [-0.06, -0.03, 0, 0.03, 0.06];

/** The saws a supersaw is made of, one wave each. */
export function supersawVoices(points = 129): number[][] {
	return SAWS.map((d, i) => wave(points, (t) => saw(t * (1 + d) + i * 0.19)));
}

const WAVES: Readonly<Record<string, (points: number) => number[]>> = {
	sine: (n) => wave(n, (t) => Math.sin(2 * Math.PI * t)),
	triangle: (n) => wave(n, (t) => 1 - 4 * Math.abs(((t + 0.25) % 1) - 0.5)),
	sawtooth: (n) => wave(n, saw),
	square: (n) => wave(n, (t) => (t % 1 < 0.5 ? 1 : -1)),
	pulse: (n) => pulseWave(0.5, n),
	supersaw: (n) => {
		const voices = supersawVoices(n);
		return Array.from({ length: n }, (_, i) => voices.reduce((sum, v) => sum + (v[i] ?? 0), 0) * (1.4 / SAWS.length));
	},
	white: (n) => Array.from({ length: n }, (_, i) => noise(i)),
	pink: (n) => dullNoise(n, 0.6),
	brown: (n) => dullNoise(n, 0.93),
};
/** superdough's short names, and the ZzFX synths (`z_sine`) by the wave they start from. */
const ALIASES: Readonly<Record<string, string>> = { sin: 'sine', tri: 'triangle', saw: 'sawtooth', sqr: 'square', z_sine: 'sine', z_triangle: 'triangle', z_sawtooth: 'sawtooth', z_square: 'square', z_noise: 'white' };

/** The level of harmonic `n` (from 1) of each wave, the first at 1. A noise has every frequency: its level there. */
const HARMONICS: Readonly<Record<string, (n: number) => number>> = {
	sine: (n) => (n === 1 ? 1 : 0),
	triangle: (n) => (n % 2 ? 1 / n ** 2 : 0),
	sawtooth: (n) => 1 / n,
	square: (n) => (n % 2 ? 1 / n : 0),
	pulse: (n) => (n % 2 ? 1 / n : 0),
	supersaw: (n) => 1 / n,
	white: () => 1,
	pink: (n) => 1 / Math.sqrt(n),
	brown: (n) => 1 / n,
};

/** The sounds the card has a button for, three to a row. */
export const SYNTHS = ['sine', 'triangle', 'sawtooth', 'square', 'pulse', 'supersaw', 'white', 'pink', 'brown'] as const;

const waveName = (name: string) => ALIASES[name] ?? name;

export interface Synth {
	/** As the code names it: `saw`. */
	readonly name: string;
	/** The wave it plays: `sawtooth`. */
	readonly wave: string;
}

/**
 * The synths `text` (`"sawtooth"`, with its quotes) names, each once, in their order: one, or those of a pattern
 * (`"<sawtooth square>"`). None when it names a sound that is not one of these.
 */
export function synthsOf(text: string | undefined): Synth[] {
	const inner = /^\s*(["'`])([\s\S]*)\1\s*$/.exec(text ?? '')?.[2];
	// The numbers, `:n` and the signs of the mini-notation are not names.
	const names = [...new Set(inner?.replace(/:\w+/g, ' ').match(/[A-Za-z_]\w*/g) ?? [])];
	const synths = names.map((name) => ({ name, wave: waveName(name) }));
	return synths.every((s) => Object.hasOwn(WAVES, s.wave)) ? synths : [];
}

/** What the card of a part's sound is called. */
export const soundTitle = (text: string | undefined) => (synthsOf(text).length ? 'Oscillator' : 'Sound');

/** Two turns of `wave` (a name of `SYNTHS` or of a `Synth`), from -1 to 1. */
export function wavePoints(wave: string, points = 129): number[] {
	return WAVES[wave]?.(points) ?? [];
}

/** The level of the first `count` harmonics of `wave`, 0 to 1. */
export function harmonicsOf(wave: string, count = 24): number[] {
	const level = HARMONICS[wave];
	return level ? Array.from({ length: count }, (_, i) => level(i + 1)) : [];
}
