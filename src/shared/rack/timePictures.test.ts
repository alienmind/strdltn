import assert from 'node:assert/strict';
import test from 'node:test';
import { readRack } from './read.ts';
import { grooveOf, grooveSteps, maskCells, repeatBar, repeatsOf } from './timePictures.ts';

const card = (code: string, kind: string) => readRack(code, 0)!.cards.find((c) => c.kind === kind)!;

test('swing is swingBy a third; swingBy reads its amount and slices', () => {
	assert.deepEqual(grooveOf(card('$a: s("hh*8").swing(4)\n', 'swing')), { amount: 1 / 3, slices: 4 });
	assert.deepEqual(grooveOf(card('$a: s("hh*8").swingBy(.2, 2)\n', 'swingBy')), { amount: 0.2, slices: 2 });
	// A fraction is a pattern to the knob, a number to the picture.
	assert.equal(grooveOf(card('$a: s("hh*8").swingBy(1/4, 2)\n', 'swingBy')).amount, 0.25);
	// A pattern for the amount: the default third, as the engine's picture.
	assert.equal(grooveOf(card('$a: s("hh*8").swingBy("<0 .3>", 4)\n', 'swingBy')).amount, 1 / 3);
});

test('the groove moves the second step of each slice by half the amount of a slice', () => {
	const steps = grooveSteps(1 / 3, 2);
	assert.deepEqual(steps.map((s) => s.straight), [0, 0.25, 0.5, 0.75]);
	assert.deepEqual(steps.map((s) => Math.round(s.swung * 1000) / 1000), [0, 0.333, 0.5, 0.833]);
	assert.deepEqual(grooveSteps(0, 4).map((s) => s.swung), grooveSteps(0, 4).map((s) => s.straight));
});

test('fast plays the pattern factor times a cycle, slow one over factor', () => {
	assert.deepEqual(repeatsOf(card('$a: s("bd sd").fast(3)\n', 'fast')), { times: 3, factor: 3 });
	assert.deepEqual(repeatsOf(card('$a: s("bd sd").slow(2)\n', 'slow')), { times: 0.5, factor: 2 });
	assert.equal(repeatsOf(card('$a: s("bd sd").fast("<1 2>")\n', 'fast')), undefined);
});

test('the repeat bar has a block per copy, the last one cut at the cycle', () => {
	assert.deepEqual(repeatBar(2), [{ begin: 0, end: 0.5 }, { begin: 0.5, end: 1 }]);
	assert.deepEqual(repeatBar(0.5), [{ begin: 0, end: 1 }]);
	assert.deepEqual(repeatBar(1.5), [{ begin: 0, end: 2 / 3 }, { begin: 2 / 3, end: 1 }]);
	assert.equal(repeatBar(100).length, 16);
	assert.deepEqual(repeatBar(0), []);
});

test('a mask is a row of cells on the finest grid that holds its steps', () => {
	assert.deepEqual(maskCells('"t ~ t t"'), [1, 0, 1, 1]);
	assert.deepEqual(maskCells('"1 0 1 1"'), [1, 0, 1, 1]);
	// A step longer than the grid's holds its note: a lower cell after the first.
	assert.deepEqual(maskCells('"t [t t] ~ t"'), [1, 0.35, 1, 1, 0, 0, 1, 0.35]);
	assert.deepEqual(maskCells('"t@3 t"'), [1, 0.35, 0.35, 1]);
	assert.deepEqual(maskCells('"<t f> t"'), [1, 1]);
	assert.equal(maskCells('MASK'), undefined);
});
