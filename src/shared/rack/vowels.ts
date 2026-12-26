// The Vowel card: superdough 1.3.0's formants (vowel.mjs), the five resonances that make a sound speak a vowel, as a
// curve over the frequencies and as a mouth: the first formant opens it, the second one spreads it.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to vowels.test.ts first.

/** Frequencies in hertz and their levels. */
export const FORMANTS = {
	a: [[660, 1120, 2750, 3000, 3350], [1, 0.5012, 0.0708, 0.0631, 0.0126]],
	e: [[440, 1800, 2700, 3000, 3300], [1, 0.1995, 0.1259, 0.1, 0.1]],
	i: [[270, 1850, 2900, 3350, 3590], [1, 0.0631, 0.0631, 0.0158, 0.0158]],
	o: [[430, 820, 2700, 3000, 3300], [1, 0.3162, 0.0501, 0.0794, 0.01995]],
	u: [[370, 630, 2750, 3000, 3400], [1, 0.1, 0.0708, 0.0316, 0.01995]],
	ae: [[650, 1515, 2400, 3000, 3350], [1, 0.5, 0.1008, 0.0631, 0.0126]],
	aa: [[560, 900, 2570, 3000, 3300], [1, 0.5, 0.0708, 0.0631, 0.0126]],
	oe: [[500, 1430, 2300, 3000, 3300], [1, 0.2, 0.0708, 0.0316, 0.01995]],
	ue: [[250, 1750, 2150, 3200, 3300], [1, 0.1, 0.0708, 0.0316, 0.01995]],
	y: [[400, 1460, 2400, 3000, 3300], [1, 0.2, 0.0708, 0.0316, 0.02995]],
	uh: [[600, 1250, 2100, 3100, 3500], [1, 0.3, 0.0608, 0.0316, 0.01995]],
	un: [[500, 1240, 2280, 3000, 3500], [1, 0.1, 0.1708, 0.0216, 0.02995]],
	en: [[600, 1480, 2450, 3200, 3300], [1, 0.15, 0.0708, 0.0316, 0.02995]],
	an: [[700, 1050, 2500, 3000, 3300], [1, 0.1, 0.0708, 0.0316, 0.02995]],
	on: [[500, 1080, 2350, 3000, 3300], [1, 0.1, 0.0708, 0.0316, 0.02995]],
} as const satisfies Record<string, readonly [readonly number[], readonly number[]]>;

export type VowelName = keyof typeof FORMANTS;
export const VOWELS = Object.keys(FORMANTS) as readonly VowelName[];

/** The vowels a `vowel(...)` argument names, in order, each once. */
export function vowelsOf(text: string | undefined): VowelName[] {
	return [...new Set((text ?? '').match(/[a-z]+/g) ?? [])].filter((name): name is VowelName => (VOWELS as readonly string[]).includes(name));
}

/** How far the mouth opens (up) and spreads (across), 0 to 1. */
export function mouth(vowel: VowelName): { open: number; wide: number } {
	const [[first, second]] = FORMANTS[vowel];
	const place = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
	return { open: place(first, 200, 720), wide: place(second, 500, 1900) };
}

/** The formants as peaks over a log scale of 200 to 4000 Hz, `points` levels from 0 to 1. */
export function formantCurve(vowel: VowelName, points = 96): number[] {
	const [freqs, gains] = FORMANTS[vowel];
	return Array.from({ length: points }, (_, i) => {
		const hz = 200 * 20 ** (i / (points - 1));
		// The levels run from 1 down to a hundredth: a square root keeps the high formants in sight.
		return Math.max(...freqs.map((f, k) => Math.sqrt(gains[k] ?? 0) / (1 + ((Math.log2(hz / f) * 9) ** 2))));
	});
}
