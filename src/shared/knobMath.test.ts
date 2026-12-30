import assert from 'node:assert/strict';
import test from 'node:test';
import { dragPixels, fingerTurn, fromNorm, nudge, originNorm, snap, toNorm } from './knobMath.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('a linear range maps both ways', () => {
	const range = { min: 0, max: 2 };
	near(toNorm(range, 0.5), 0.25);
	near(fromNorm(range, 0.25), 0.5);
	near(toNorm(range, 5), 1);
	near(toNorm(range, -1), 0);
});

test('a log range puts each decade at the same turn', () => {
	const range = { min: 20, max: 20000, log: true };
	near(toNorm(range, 200), 1 / 3);
	near(toNorm(range, 2000), 2 / 3);
	near(fromNorm(range, 1 / 3), 200);
});

test('a backwards range turns from the low end to the high end', () => {
	const range = { min: 127, max: 0 };
	near(toNorm(range, 0), 0);
	near(toNorm(range, 127), 1);
});

test('a step snaps from the low end, not from zero', () => {
	const range = { min: 1, max: 10, step: 3 };
	assert.equal(snap(range, 5), 4);
	assert.equal(snap(range, 6), 7);
	assert.equal(fromNorm(range, 1), 10);
});

test('a list knob takes only its values', () => {
	const range = { min: 0, max: 0, values: [4, 8, 12, 16] };
	near(toNorm(range, 12), 2 / 3);
	assert.equal(fromNorm(range, 0.6), 12);
	assert.equal(snap(range, 9), 8);
	assert.equal(dragPixels(range), 24);
});

test('the arc of a range around zero starts at zero', () => {
	near(originNorm({ min: -1, max: 1 }), 0.5);
	assert.equal(originNorm({ min: 0, max: 1 }), 0);
	assert.equal(originNorm({ min: 20, max: 20000, log: true }), 0);
});

test('a notch moves to the next value of a list or a coarse step, a share of the arc otherwise', () => {
	assert.equal(nudge({ min: 0, max: 0, values: [4, 8, 12] }, 8, 1, 0.025), 12);
	assert.equal(nudge({ min: 0, max: 0, values: [4, 8, 12] }, 12, 1, 0.025), 12);
	assert.equal(nudge({ min: 0, max: 7, step: 1 }, 3, -1, 0.025), 2);
	near(nudge({ min: 0, max: 1 }, 0.5, 1, 0.025), 0.525);
	near(nudge({ min: 0, max: 1 }, 0, -1, 0.025), 0);
});

test('a finger turns slower than a mouse, and finely when it is far beside the knob', () => {
	const range = { min: 0, max: 1 };
	near(fingerTurn(range, dragPixels(range), 0), 1 / 1.6);
	near(fingerTurn(range, 50, 100), fingerTurn(range, 50, 0) / 5);
	assert.ok(fingerTurn(range, -50, 0) < 0);
	const list = { min: 0, max: 0, values: [1, 2, 3] };
	near(fingerTurn(list, 24, 0), 0.5);
});
