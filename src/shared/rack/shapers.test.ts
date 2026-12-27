import assert from 'node:assert/strict';
import test from 'node:test';
import { must } from '../must.ts';
import { crushed, crushWave, shapeCurve, shaped } from './shapers.ts';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('shape: the straight line at 0, a harder knee as the amount grows, odd, held by the volume', () => {
	assert.equal(shaped(0.5, 0), 0.5);
	// Amount .5: k = 2, so .5 becomes 1.5 / 2.
	assert.ok(near(shaped(0.5, 0.5), 0.75));
	assert.ok(near(shaped(-0.5, 0.5), -0.75));
	assert.ok(near(shaped(1, 0.9), 1));
	assert.ok(near(shaped(1, 0.5, 0.5), 0.5));
	assert.ok(Number.isFinite(shaped(0.3, 1)) && shaped(0.3, 1) > 0.99);
	const curve = shapeCurve(0.6, 1, 5);
	assert.equal(curve[2], 0);
	assert.ok(near(must(curve[0], 'curve[0]'), -must(curve[4], 'curve[4]')));
});

test('crush rounds to the steps of its bits', () => {
	assert.equal(crushed(0.3, 1), 0);
	assert.equal(crushed(0.6, 1), 1);
	assert.equal(crushed(0.3, 2), 0.5);
	assert.equal(crushed(0.3, 0), 0);
	assert.ok(near(crushed(0.3, 16), Math.round(0.3 * 32768) / 32768));
	const { before, after } = crushWave(2, 9);
	assert.equal(before.length, 9);
	assert.deepEqual(new Set(after.map((v) => Math.abs(v))), new Set([0, 0.5, 1]));
});
