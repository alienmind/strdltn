// The cycles a conditional function applies in, as a picture: `every(n)` is `firstOf(n)`, which applies in the cycles `n`
// divides, `lastOf(n)` in the last of every `n` (@strudel/core 1.2.6, pattern.mjs).
// @credits Strudel
//
// To change the behavior, add a case to chance.test.ts first.
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

export const CONDITION_KINDS = ['every', 'firstOf', 'lastOf'];

/** Of `cycles` cycles from cycle 0, the ones a condition card applies its function in; undefined for another card. */
export function conditionCycles(card: RackCard, cycles = 8): boolean[] | undefined {
	if (!CONDITION_KINDS.includes(card.kind)) return undefined;
	const n = Math.round(playedValue(card, `${card.kind}#0`) ?? 0);
	if (n < 1) return Array.from({ length: cycles }, () => false);
	return Array.from({ length: cycles }, (_, i) => (card.kind === 'lastOf' ? i % n === n - 1 : i % n === 0));
}
