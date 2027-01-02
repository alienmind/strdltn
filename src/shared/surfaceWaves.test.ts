import assert from 'node:assert/strict';
import test from 'node:test';
import { lit, places } from './surfaceWaves.ts';

test('a peak is a share of the height from -60 dB to 0', () => {
	assert.deepEqual([lit(null), lit(-60), lit(-30), lit(3)], [0, 0, 0.5, 1]);
});

test('an older peak is left of a newer one, and the newest at the right edge', () => {
	assert.deepEqual(places(3, 4), [0.25, 0.5, 0.75]);
	assert.deepEqual(places(4, 4), [0, 0.25, 0.5, 0.75]);
});
