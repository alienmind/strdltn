import assert from 'node:assert/strict';
import test from 'node:test';
import { moveNumber, movePeriod, stepFor } from './numberStep.ts';

test('a step is about a fiftieth of what is set, on a round number', () => {
	assert.equal(stepFor(1420), 20);
	assert.equal(stepFor(1), 0.02);
	assert.equal(stepFor(-108), 2);
	assert.equal(stepFor(0), 0.01);
	assert.equal(stepFor(NaN), 0.01);
});

test('a number moves on the grid of its step, without a tail, and stops at its lowest', () => {
	assert.equal(moveNumber(0.1, 0.1, 2), 0.3);
	assert.equal(moveNumber(483, 20, 1), 500);
	assert.equal(moveNumber(0.2, 0.1, -5, 0), 0);
	assert.equal(moveNumber(0, 0.1, -5), -0.5);
});

test('the turn of a wave goes in whole cycles, and in halves under one', () => {
	assert.equal(movePeriod(4, 24, false, 0.0625), 28);
	assert.equal(movePeriod(2.4, -1, false, 0.0625), 2);
	assert.equal(movePeriod(1, -2, false, 0.0625), 0.25);
	assert.equal(movePeriod(0.25, 3, false, 0.0625), 2);
	assert.equal(movePeriod(0.0625, -1, false, 0.0625), 0.0625);
	assert.equal(movePeriod(4, 1, true, 0.0625), 4.1);
	assert.equal(movePeriod(0.0625, -1, true, 0.0625), 0.0625);
});
