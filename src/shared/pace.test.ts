import assert from 'node:assert/strict';
import test from 'node:test';
import { Pace } from './pace.ts';

const run = (pace: Pace, n: number) => Array.from({ length: n }, () => pace.due());

test('pace: every frame passes at the normal pace', () => {
	assert.deepEqual(run(new Pace(), 3), [true, true, true]);
});

test('pace: a factor lets one frame in that many through, rounded', () => {
	const pace = new Pace();
	pace.set(3);
	assert.deepEqual(run(pace, 6), [false, false, true, false, false, true]);
	pace.set(1.9);
	assert.deepEqual(run(pace, 2).filter(Boolean).length, 1);
	pace.set(0);
	assert.deepEqual(run(pace, 2), [true, true]);
});
