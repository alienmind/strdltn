// Cases for the pump scope geometry in pump.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PUMP_HISTORY, pumpPoints, pushLevel } from './pump.ts';

test('pushLevel adds at the end and keeps the newest PUMP_HISTORY', () => {
	const history: number[] = [];
	for (let i = 0; i < PUMP_HISTORY + 5; i++) pushLevel(history, i);
	assert.equal(history.length, PUMP_HISTORY);
	assert.equal(history[0], 5);
	assert.equal(history.at(-1), PUMP_HISTORY + 4);
});

test('pushLevel changes the history it was given', () => {
	const history = [0.1];
	pushLevel(history, 0.2);
	assert.deepEqual(history, [0.1, 0.2]);
});

test('pumpPoints puts the newest level at the right edge and spaces them by the history length', () => {
	const points = pumpPoints([0, 1], 94, 50, 2);
	assert.deepEqual(points.at(-1), { x: 94, y: 2 });
	assert.equal(points[0]?.x, 94 - 94 / (PUMP_HISTORY - 1));
	assert.equal(points[0]?.y, 48);
});

test('pumpPoints draws a level above 1 at the top', () => {
	assert.equal(pumpPoints([0, 3], 10, 50, 2).at(-1)?.y, 2);
});

test('pumpPoints of fewer than two levels is a flat line on the baseline', () => {
	assert.deepEqual(pumpPoints([], 10, 50, 2).map((p) => p.y), [48, 48]);
	assert.deepEqual(pumpPoints([0.7], 10, 50, 2).map((p) => p.y), [48, 48]);
});
