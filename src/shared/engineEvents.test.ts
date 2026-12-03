import assert from 'node:assert/strict';
import test from 'node:test';
import { cycleAt, readEngineClock, readEngineEvent } from './engineEvents.ts';

test('engineEvents: a clock is read only with finite numbers and a speed above zero', () => {
	assert.deepEqual(readEngineClock({ cycle: 74.5, cps: 0.55, at: 1000, extra: 1 }), { cycle: 74.5, cps: 0.55, at: 1000 });
	assert.equal(readEngineClock({ cycle: '1', cps: 0.5, at: 1 }), undefined);
	assert.equal(readEngineClock({ cycle: 1, cps: 0, at: 1 }), undefined);
	assert.equal(readEngineClock({ cycle: Number.NaN, cps: 0.5, at: 1 }), undefined);
	assert.equal(readEngineClock(null), undefined);
});

test('engineEvents: an event is one of the three kinds, else nothing', () => {
	assert.deepEqual(readEngineEvent({ type: 'engineTransport', started: true }), { type: 'engineTransport', started: true });
	assert.deepEqual(readEngineEvent({ type: 'engineClock', clock: { cycle: 2, cps: 1, at: 5 } }), { type: 'engineClock', clock: { cycle: 2, cps: 1, at: 5 } });
	assert.equal(readEngineEvent({ type: 'engineClock', clock: { cycle: 2 } }), undefined);
	assert.equal(readEngineEvent({ type: 'engineTransport', started: 'yes' }), undefined);
	assert.deepEqual(readEngineEvent({ type: 'engineDraws', on: false }), { type: 'engineDraws', on: false });
	assert.equal(readEngineEvent({ type: 'play' }), undefined);
	assert.equal(readEngineEvent('engineClock'), undefined);
});

test('engineEvents: the cycle moves on with the wall time at the engine speed', () => {
	const clock = { cycle: 74, cps: 0.5, at: 10_000 };
	assert.equal(cycleAt(clock, 10_000), 74);
	assert.equal(cycleAt(clock, 12_000), 75);
	assert.equal(cycleAt(clock, 9_000), 73.5);
});
