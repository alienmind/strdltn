import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PadRhythm, rhythmOf, rhythmSteps, sixteenths, spreads } from './padRhythm.ts';
import { euclid } from '../euclid.ts';

const text = (hits: readonly number[]) => hits.map((hit) => (hit ? 'x' : '.')).join('');

test('a rhythm is an Euclid one until it is varied, and its ring has the same steps', () => {
	const even = { length: 16, density: 5, variation: 0, offset: 0 };
	assert.equal(text(rhythmSteps(even).hits), 'x..x..x..x..x...');
	const later = rhythmSteps({ ...even, offset: 1 });
	assert.equal(text(later.hits), '.x..x..x..x..x..');
	const { k, n, r } = later.ring!;
	assert.deepEqual(euclid(k, n, r).map(Number), later.hits);
	assert.equal(rhythmSteps({ ...even, variation: 3 }).ring, undefined);
});

test('the variations are all the spreads, each once, and are read back from the steps', () => {
	assert.equal(spreads({ length: 16, density: 8 }), 6435);
	const all = Array.from({ length: spreads({ length: 8, density: 3 }) }, (_, variation) => text(rhythmSteps({ length: 8, density: 3, variation, offset: 0 }).hits));
	assert.equal(new Set(all).size, 21);
	assert.ok(all.every((steps) => steps.startsWith('x') && steps.split('x').length === 4));
	for (const steps of [...all, '.xx.x...', '........', 'xxxxxxxx']) assert.equal(text(rhythmSteps(rhythmOf([...steps].map((one) => Number(one === 'x')))).hits), steps);
});

test('a row in another grid is read in sixteenths', () => {
	assert.equal(text(sixteenths({ hits: [1, 0, 1, 1], rate: 4 })), 'x.......x...x...');
	assert.equal(text(sixteenths({ hits: [1, 1, 0, 1], rate: 32 })), 'xx');
});

test('a pad of a lane gives its first value, and the next one with each press more', () => {
	const pads = new PadRhythm();
	let row = rhythmSteps({ length: 16, density: 4, variation: 0, offset: 0 }).hits;
	const press = (lane: number, pad: number) => {
		const { rhythm, text: said } = pads.press('bd', row, lane, pad);
		row = rhythmSteps(rhythm).hits;
		return said;
	};
	assert.deepEqual([press(1, 1), press(1, 1), press(1, 2)], ['Density: 8', 'Density: 7', 'Density: 12']);
	assert.deepEqual([press(0, 1), row.length], ['Length: 8', 8], 'the hits fit the shorter pattern');
	assert.deepEqual([press(1, 0), press(1, 0), press(1, 0), press(3, 0), press(3, 2)], ['Density: 2', 'Density: 1', 'Density: 0', 'Offset: 1', 'Offset: 4']);
});
