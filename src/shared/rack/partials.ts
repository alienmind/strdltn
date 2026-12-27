// The Harmonics card: the levels a `partials([1, 0, .5])` gives the harmonics of a wave, as bars under the hand, and
// the wave they add up to with the phases of `phases([...])`, as superdough 1.3.0 builds it (synth.mjs, `waveformN`).
// @credits Strudel (superdough)
//
// To change the behavior, add a case to partials.test.ts first.

/** The most harmonics the card shows and writes. */
export const MOST_PARTIALS = 32;

/** The numbers of a list as the code writes it, `[1, .5, 0]` or `"1:.5:0"`. Undefined for anything that is not one. */
export function readList(text: string | undefined): number[] | undefined {
	const inner = /^\s*\[([\s\d.,-]*)\]\s*$/.exec(text ?? '')?.[1] ?? /^\s*["'`]([\s\d.:-]*)["'`]\s*$/.exec(text ?? '')?.[1]?.replaceAll(':', ',');
	if (inner === undefined) return undefined;
	const numbers = inner.split(',').map((part) => part.trim()).filter(Boolean).map(Number);
	return numbers.length && numbers.every(Number.isFinite) ? numbers.slice(0, MOST_PARTIALS) : undefined;
}

export function writeList(values: readonly number[]): string {
	return `[${values.map((v) => String(Math.round(v * 100) / 100)).join(', ')}]`;
}

/** The level a wave gives harmonic `n` by itself, before `partials` scales it, with its place in the turn. */
function harmonic(wave: string, n: number): readonly [number, number] {
	if (wave.startsWith('saw')) return [0, -1 / n];
	if (wave.startsWith('sq')) return [0, n % 2 ? 1 / n : 0];
	if (wave.startsWith('user')) return [0, 1];
	return [n % 2 ? 1 / (n * n) : 0, 0];
}

/** One turn of the wave, its highest point at 1. `wave` is the part's sound: `user`, `saw`, `square`, `triangle`. */
export function partialsWave(levels: readonly number[], phases: readonly number[] = [], wave = 'user', points = 129): number[] {
	const terms = levels.map((level, i) => {
		const [re, im] = harmonic(wave, i + 1);
		const turn = 2 * Math.PI * (phases[i] ?? 0);
		const real = re * level * Math.cos(turn) - im * level * Math.sin(turn);
		// Upstream rotates the imaginary part with the real one already turned.
		return [real, Math.sin(turn) * real + im * level * Math.cos(turn)] as const;
	});
	const values = Array.from({ length: points }, (_, k) => {
		const x = (2 * Math.PI * k) / (points - 1);
		return terms.reduce((sum, [re, im], i) => sum + re * Math.cos((i + 1) * x) + im * Math.sin((i + 1) * x), 0);
	});
	const peak = Math.max(1e-9, ...values.map(Math.abs));
	return values.map((v) => v / peak);
}

/** `levels` with the bar at `index` set to `level`, the bars before it filled with 0. */
export function withLevel(levels: readonly number[], index: number, level: number): number[] {
	const size = Math.min(MOST_PARTIALS, Math.max(levels.length, index + 1));
	return Array.from({ length: size }, (_, i) => (i === index ? Math.round(Math.min(1, Math.max(0, level)) * 100) / 100 : (levels[i] ?? 0)));
}
