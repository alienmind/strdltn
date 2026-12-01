// The chance and condition cards of the Rack as pictures: how likely each step is to play or to be changed
// (`degradeBy`, `sometimesBy`, `often`...), and the cycles a conditional function applies in (`every`, `firstOf`,
// `lastOf`). The amounts are @strudel/core 1.2.6's (signal.mjs: `sometimes` is .5, `often` .75, `rarely` .25,
// `almostNever` .1, `almostAlways` .9, `degrade` drops half; pattern.mjs: `every(n)` is `firstOf(n)`, which applies
// in the cycles `n` divides, `lastOf(n)` in the last of every `n`).
// @credits Strudel
//
// To change the behavior, add a case to chance.test.ts first.
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

/** The chance of each named function, and whether it drops events (degrade) or changes them (sometimes). */
const CHANCES: Readonly<Record<string, { chance?: number; drops: boolean }>> = {
	degradeBy: { drops: true },
	degrade: { chance: 0.5, drops: true },
	sometimesBy: { drops: false },
	someCyclesBy: { drops: false },
	sometimes: { chance: 0.5, drops: false },
	someCycles: { chance: 0.5, drops: false },
	often: { chance: 0.75, drops: false },
	rarely: { chance: 0.25, drops: false },
	almostNever: { chance: 0.1, drops: false },
	almostAlways: { chance: 0.9, drops: false },
};

export const CHANCE_KINDS = Object.keys(CHANCES);
export const CONDITION_KINDS = ['every', 'firstOf', 'lastOf'];

export interface Chance {
	/** 0 to 1: how likely an event is dropped (`drops`) or changed. */
	chance: number;
	drops: boolean;
	/** Per cycle (`someCyclesBy`), not per event. */
	perCycle: boolean;
}

/** The chance a chance card plays, from its first knob or the function's own amount; undefined for another card. */
export function chanceOf(card: RackCard): Chance | undefined {
	const known = CHANCES[card.kind];
	if (!known) return undefined;
	const written = playedValue(card, `${card.kind}#0`);
	const chance = Math.min(1, Math.max(0, known.chance ?? written ?? 0.5));
	return { chance, drops: known.drops, perCycle: card.kind.startsWith('someCycles') };
}

/** Of `cycles` cycles from cycle 0, the ones a condition card applies its function in; undefined for another card. */
export function conditionCycles(card: RackCard, cycles = 8): boolean[] | undefined {
	if (!CONDITION_KINDS.includes(card.kind)) return undefined;
	const n = Math.round(playedValue(card, `${card.kind}#0`) ?? 0);
	if (n < 1) return Array.from({ length: cycles }, () => false);
	return Array.from({ length: cycles }, (_, i) => (card.kind === 'lastOf' ? i % n === n - 1 : i % n === 0));
}
