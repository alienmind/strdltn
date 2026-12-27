// Euclidean rhythms for the step sequencer's ring: `k` hits spread over `n` steps as evenly as they go, turned `r`
// steps to the right, written in mini-notation as `bd(k,n,r)`. The pattern must be the one upstream plays for
// `bd(k,n,r)`, step for step, so it is Bjorklund's pairing as @strudel/core 1.2.6 does it (euclid.mjs), checked against
// upstream for every k <= n <= 32 in mini.test.ts.
import { must } from './must.ts';

/** `k` hits over `n` steps, the first step a hit (for k > 0). */
export function bjorklund(k: number, n: number): boolean[] {
	k = Math.max(0, Math.min(k, n));
	if (n <= 0) return [];
	if (k === 0) return new Array(n).fill(false);
	// Two groups of sequences: k ones and n - k zeros. Each round pairs the smaller group onto the larger, until one
	// group has at most one sequence left.
	let ones: boolean[][] = Array.from({ length: k }, () => [true]);
	let zeros: boolean[][] = Array.from({ length: n - k }, () => [false]);
	while (Math.min(ones.length, zeros.length) > 1) {
		if (ones.length > zeros.length) {
			// More ones: each zero sequence goes onto a one; the ones left over become the new remainder.
			const paired = zeros.map((zero, i) => [...must(ones[i], 'a one sequence'), ...zero]);
			zeros = ones.slice(zeros.length);
			ones = paired;
		} else {
			const paired = ones.map((one, i) => [...one, ...must(zeros[i], 'a zero sequence')]);
			zeros = zeros.slice(ones.length);
			ones = paired;
		}
	}
	return [...ones.flat(), ...zeros.flat()];
}

/** The hits of `bd(k,n,r)`: Bjorklund turned `r` steps to the right, as upstream's `rotate(b, -r)`. */
export function euclid(k: number, n: number, r = 0): boolean[] {
	const base = bjorklund(k, n);
	return base.map((_, i) => base[(((i - r) % n) + n) % n] ?? false);
}

/**
 * The `(k, n, r)` that gives exactly `hits`, with the smallest `n` that divides the row and the smallest `r`, or
 * undefined. A row with no hit, or a hit on every step, is not called Euclid.
 */
export function findEuclid(hits: boolean[]): { k: number; n: number; r: number } | undefined {
	const total = hits.length;
	const k = hits.filter(Boolean).length;
	if (!k || k === total) return undefined;
	for (let n = 1; n <= total; n++) {
		if (total % n) continue;
		const every = total / n;
		// The row must fall on the grid of n steps.
		if (hits.some((hit, i) => hit && i % every)) continue;
		const coarse = Array.from({ length: n }, (_, i) => hits[i * every]);
		const kk = coarse.filter(Boolean).length;
		if (kk !== k) continue;
		for (let r = 0; r < n; r++) {
			const candidate = euclid(kk, n, r);
			if (candidate.every((hit, i) => hit === coarse[i])) return { k: kk, n, r };
		}
	}
	return undefined;
}
