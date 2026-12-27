import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LATENCY, latencyLabel, latencyOf, latencyParam } from './latency.ts';

test('a name of the Web Audio API is taken as it is', () => {
	assert.equal(latencyOf('interactive'), 'interactive');
	assert.equal(latencyOf('balanced'), 'balanced');
	assert.equal(latencyOf('playback'), 'playback');
});

test('seconds come as a number or as text, kept between 1 ms and 1 s', () => {
	assert.equal(latencyOf(0.05), 0.05);
	assert.equal(latencyOf('0.05'), 0.05);
	assert.equal(latencyOf(0), 0.001);
	assert.equal(latencyOf(5), 1);
});

test('anything else is the default', () => {
	for (const value of [undefined, null, '', ' ', 'fast', Number.NaN, {}, true]) assert.equal(latencyOf(value), DEFAULT_LATENCY);
});

test('the address and the label read back to the same hint', () => {
	for (const hint of ['playback', 0.02] as const) assert.equal(latencyOf(latencyParam(hint)), hint);
	assert.equal(latencyLabel(0.02), '0.02 s');
	assert.equal(latencyLabel('balanced'), 'balanced');
});
