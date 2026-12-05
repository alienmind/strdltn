import assert from 'node:assert/strict';
import test from 'node:test';
import { droppedBetween, emptyStutter, quantile, recordSlot, summarizeStutter } from './stutter.ts';

test('stutter: slots of one wake-up count as one tick, on-time wake-ups are not late', () => {
	const state = emptyStutter();
	for (let tick = 0; tick < 5; tick++) {
		recordSlot(state, tick * 0.1, 0.05, 0.15, tick * 100);
		recordSlot(state, tick * 0.1 + 0.05, 0.05, 0.12, tick * 100 + 1);
	}
	const summary = summarizeStutter(state);
	assert.equal(summary.ticks, 5);
	assert.equal(summary.slots, 10);
	assert.equal(summary.dropped, 0);
	assert.equal(summary.tickLateMs.max, 0);
	assert.equal(summary.marginMs.min, 120);
});

test('stutter: a gap of phases is the dropped slots, a late wake-up shows in the lateness', () => {
	const state = emptyStutter();
	recordSlot(state, 1.0, 0.05, 0.1, 0);
	recordSlot(state, 1.05, 0.05, 0.1, 100);
	// Two slots skipped as too late (1.10 and 1.15), the wake-up 300 ms late.
	recordSlot(state, 1.2, 0.05, 0.02, 500);
	const summary = summarizeStutter(state);
	assert.equal(summary.dropped, 2);
	assert.equal(summary.tickLateMs.max, 300);
	assert.equal(summary.tickLateMs.over100, 1);
});

test('stutter: a stop and a new start is not counted as dropped slots', () => {
	const state = emptyStutter();
	recordSlot(state, 40, 0.05, 0.1, 0);
	recordSlot(state, 0.01, 0.05, 0.1, 5000);
	recordSlot(state, 60, 0.05, 0.1, 9000);
	assert.equal(summarizeStutter(state).dropped, 0);
});

test('stutter: quantile of an empty list is null', () => {
	assert.equal(quantile([], 0.5), null);
	assert.equal(quantile([3, 1, 2], 0.5), 2);
});

test('stutter: the slots dropped between two read slots, none across a restart', () => {
	assert.equal(droppedBetween(undefined, 1, 0.05), 0);
	assert.equal(droppedBetween(1, 1.05, 0.05), 0);
	assert.equal(droppedBetween(1, 1.2, 0.05), 3);
	assert.equal(droppedBetween(1, 5, 0.05), 0);
	assert.equal(droppedBetween(2, 1, 0.05), 0);
});
