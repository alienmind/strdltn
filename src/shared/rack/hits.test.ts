import assert from 'node:assert/strict';
import test from 'node:test';
import { hitStep, isPartHit, type PartHit, partHit, playsHit, stepAt } from './hits.ts';

const hit = (sound: string, cycle: number): PartHit => ({ sound, cycle, wait: 0 });

test('a note with a sound name is a hit, and one that is late is due now', () => {
	assert.deepEqual(partHit({ s: 'bd', gain: 0.5 }, 3.25, 81.6), { sound: 'bd', cycle: 3.25, wait: 82 });
	assert.equal(partHit({ s: 'bd' }, 3, -20)?.wait, 0);
	assert.equal(partHit({ note: 'c3' }, 3, 0), undefined);
	assert.equal(partHit({ s: 'bd' }, Number.NaN, 0), undefined);
	assert.equal(isPartHit({ sound: 'bd', cycle: 1, wait: 0 }), true);
	assert.equal(isPartHit({ sound: 'bd', cycle: '1', wait: 0 }), false);
});

test('a pad plays every sample number of its sound and no other sound', () => {
	assert.equal(playsHit('bd', hit('bd', 0)), true);
	assert.equal(playsHit('bd:3', hit('bd', 0)), true);
	assert.equal(playsHit('bd', hit('RolandTR909_bd', 0)), true);
	assert.equal(playsHit('bd', hit('sd', 0)), false);
});

test('the step of a hit follows the cycle', () => {
	const row = { sound: 'hh', hits: [0, 0, 1, 0, 0, 0, 1, 0] };
	assert.equal(hitStep(row, 8, hit('hh', 5.25)), 2);
	assert.equal(hitStep(row, 8, hit('hh', 5.75)), 6);
	assert.equal(hitStep(row, 8, hit('hh', 5.5)), undefined);
	assert.equal(hitStep(row, 8, hit('bd', 5.25)), undefined);
});

test('a third of a cycle finds its step', () => {
	const row = { sound: 'cp', hits: [1, 1, 1] };
	assert.equal(hitStep(row, 3, hit('cp', 1 / 3)), 1);
	assert.equal(hitStep(row, 3, hit('cp', 7 + 2 / 3 - 1e-9)), 2);
});

test('a row of its own length goes on over the cycle, and a random one says no step', () => {
	const row = { sound: 'rim', hits: [1, 1, 1, 1, 1], rate: 16 };
	assert.equal(hitStep(row, 16, hit('rim', 1)), 16 % 5);
	assert.equal(hitStep({ ...row, dir: 'random' as const }, 16, hit('rim', 1)), undefined);
});

test('the playhead of a row is at its own step, also on an empty one', () => {
	assert.equal(stepAt({ sound: 'hh', hits: [1, 0, 0, 0] }, 4, 2.3), 1);
	assert.equal(stepAt({ sound: 'rim', hits: [1, 0, 0], rate: 4 }, 16, 1), 1);
	assert.equal(stepAt({ sound: 'rim', hits: [1, 0], dir: 'pingpong' }, 4, 1), undefined);
	assert.equal(stepAt({ sound: 'rim', hits: [] }, 4, 1), undefined);
});
