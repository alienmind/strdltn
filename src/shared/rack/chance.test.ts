import assert from 'node:assert/strict';
import test from 'node:test';
import { chanceOf, conditionCycles } from './chance.ts';
import { readRack } from './read.ts';

const cards = readRack('$a: s("hh*8").degradeBy(.3).often(x => x.fast(2)).sometimesBy(.4, rev).every(4, rev).lastOf(3, rev).firstOf(SLOW, rev)\n', 0)!.cards;
const card = (kind: string) => cards.find((c) => c.kind === kind)!;

test('the chance of each step, written or the function own', () => {
	assert.deepEqual(chanceOf(card('degradeBy')), { chance: 0.3, drops: true, perCycle: false });
	assert.deepEqual(chanceOf(card('often')), { chance: 0.75, drops: false, perCycle: false });
	assert.equal(chanceOf(card('sometimesBy'))!.chance, 0.4);
	assert.equal(chanceOf(card('every')), undefined);
});

test('the cycles a condition applies in', () => {
	assert.deepEqual(conditionCycles(card('every'), 8), [true, false, false, false, true, false, false, false]);
	assert.deepEqual(conditionCycles(card('lastOf'), 6), [false, false, true, false, false, true]);
	// A number the code does not write plainly: no cycle is known to apply.
	assert.deepEqual(conditionCycles(card('firstOf'), 2), [false, false]);
	assert.equal(conditionCycles(card('degradeBy')), undefined);
});
