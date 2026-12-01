// What the Rack draws for the calls that move notes in time: the groove of `swing` and `swingBy`, how many times a
// cycle `fast` and `slow` play the pattern, and the steps a `struct` or `mask` string lets through. The page draws them
// (src/devices/components/swing.ts, fast.ts, struct.ts).
//
// To change the behavior, add a case to timePictures.test.ts first.
import { events, parseMini } from '../mini.ts';
import { fractionOf } from './notePictures.ts';
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

/** One step of a groove: where it would be straight, and where the swing puts it, as fractions of the cycle. */
export interface GrooveStep {
	straight: number;
	swung: number;
}

/** `swing(n)` is `swingBy(1/3, n)` in @strudel/core 1.2.6. */
const SWING = 1 / 3;

/** The swing amount and slices of a `swing` or `swingBy` card, as the code (or a knob in the hand) says them. */
export function grooveOf(card: RackCard): { amount: number; slices: number } {
	if (card.kind === 'swing') return { amount: SWING, slices: playedValue(card, 'swing#0') ?? 4 };
	const written = card.params.find((p) => p.name === 'swingBy#0')?.text;
	return { amount: playedValue(card, 'swingBy#0') ?? fractionOf(written ?? '') ?? SWING, slices: playedValue(card, 'swingBy#1') ?? 4 };
}

/**
 * The groove of `swingBy(amount, slices)`: two steps a slice, the second moved later by `amount / 2` of a slice.
 * @credits Strudel (@strudel/core 1.2.6): `pat.inside(n, late(seq(0, swing / 2)))`.
 */
export function grooveSteps(amount: number, slices: number): GrooveStep[] {
	const n = Math.max(1, Math.min(32, Math.round(slices)));
	const slice = 1 / n;
	return Array.from({ length: n }, (_, i) => [
		{ straight: i * slice, swung: i * slice },
		{ straight: (i + 0.5) * slice, swung: (i + 0.5) * slice + (amount / 2) * slice },
	]).flat();
}

/** How a `fast` or `slow` card changes a cycle: how many times the pattern plays in it, as the code writes the factor. */
export function repeatsOf(card: RackCard): { times: number; factor: number } | undefined {
	const factor = playedValue(card, `${card.kind}#0`);
	if (factor === undefined || !(factor > 0)) return undefined;
	const times = card.kind === 'slow' ? 1 / factor : factor;
	return { times, factor };
}

/** The pattern's copies in one cycle, as fractions of it: `fast(2)` two halves, `slow(2)` the first half of one copy. */
export function repeatBar(times: number, cap = 16): { begin: number; end: number }[] {
	if (!(times > 0)) return [];
	const n = Math.min(cap, Math.ceil(times - 1e-9));
	return Array.from({ length: n }, (_, i) => ({ begin: i / times, end: Math.min(1, (i + 1) / times) }));
}

/** A step of a mask that lets nothing through: a rest, `0`, `f`, `false`. */
const CLOSED = new Set(['~', '-', '0', 'f', 'false']);

/**
 * The steps of the first cycle of a `struct` or `mask` string (`"t ~ t t"`, `"1 0 1 1"`), on the finest grid that holds
 * them (at most 32): 1 where a step lets the notes through, 0 where it does not. Undefined when it is not a string.
 */
export function maskCells(text: string): number[] | undefined {
	const source = /^\s*(["'`])([\s\S]*)\1\s*$/.exec(text)?.[2];
	if (source === undefined) return undefined;
	const node = parseMini(source);
	if ('error' in node) return undefined;
	const list = events(node, 0);
	const size = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 24, 32].find((n) => list.every((e) => Math.abs(e.begin * n - Math.round(e.begin * n)) < 1e-6 && Math.abs(e.end * n - Math.round(e.end * n)) < 1e-6)) ?? 32;
	const cells = Array.from({ length: size }, () => 0);
	for (const e of list) {
		if (CLOSED.has(e.value.toLowerCase())) continue;
		const from = Math.round(e.begin * size);
		const to = Math.max(from + 1, Math.round(e.end * size));
		// `struct` starts a note at each step; a long step holds it, drawn as a lower cell after the first.
		for (let i = from; i < to && i < size; i++) cells[i] = i === from ? 1 : 0.35;
	}
	return cells;
}
