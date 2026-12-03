// Cases for the level meter state in meter.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearHold, emptyMeter, feedMeter, holdText, METER_FALL, meterPicture, PEAK_HOLD_MS } from './meter.ts';

test('the first peak sets the bars and the holds', () => {
	const state = emptyMeter();
	feedMeter(state, [-12, -6], 1000);
	assert.equal(state.left, -12);
	assert.equal(state.right, -6);
	assert.equal(state.hold, -6);
	assert.equal(state.clipped, false);
});

test('a bar falls at METER_FALL dB a second when the sound stops', () => {
	const state = emptyMeter();
	feedMeter(state, [-10, -10], 1000);
	feedMeter(state, [null, null], 1500);
	assert.equal(state.left, -10 - METER_FALL / 2);
});

test('the peak number holds, then follows the level down after PEAK_HOLD_MS', () => {
	const state = emptyMeter();
	feedMeter(state, [-3, -3], 1000);
	feedMeter(state, [-20, -20], 2000);
	assert.equal(state.hold, -3);
	feedMeter(state, [-20, -20], 1000 + PEAK_HOLD_MS + 1);
	assert.equal(state.hold, -20);
});

test('above 0 dB is a clip, kept until a click', () => {
	const state = emptyMeter();
	feedMeter(state, [0.5, -1], 1000);
	feedMeter(state, [-30, -30], 1000 + PEAK_HOLD_MS * 2);
	assert.equal(state.clipped, true);
	clearHold(state);
	assert.equal(state.clipped, false);
	assert.equal(state.hold, -Infinity);
});

test('meterPicture changes only when the drawing would', () => {
	const state = emptyMeter();
	const silent = meterPicture(state);
	feedMeter(state, [-12, -12], 1000);
	const loud = meterPicture(state);
	assert.notEqual(loud, silent);
	state.left = -12.05;
	assert.equal(meterPicture(state), loud, 'less than a quarter of a dB draws the same');
	state.left = -12.5;
	assert.notEqual(meterPicture(state), loud);
	state.left = -80;
	state.right = -Infinity;
	assert.equal(meterPicture(state).split(':').slice(0, 2).join(':'), '-1:-1', 'below the floor is one picture');
});

test('meterPicture shows a clip', () => {
	const state = emptyMeter();
	const before = meterPicture(state);
	state.clipped = true;
	assert.notEqual(meterPicture(state), before);
});

test('holdText is -Inf before any sound, then two decimals', () => {
	const state = emptyMeter();
	assert.equal(holdText(state), '-Inf');
	feedMeter(state, [-3.456, -9], 1000);
	assert.equal(holdText(state), '-3.46');
});
