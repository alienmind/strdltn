import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgeBars, isFromTake, isTakeAsk, isToTake, takeBars, takeWords, timeOfCycle } from './audioTake.ts';

test('a take is as long as asked, and never longer than its scene', () => {
	assert.equal(takeBars(4, 8), 4);
	assert.equal(takeBars(8, 4), 4);
	assert.equal(takeBars(4, 0.5), 1);
});

test('the page plays a take on until its clip starts again in the song', () => {
	// Four bars of eight: the clip starts again with the second half, which has begun, and then with the scene.
	assert.equal(bridgeBars(4, 8), 4);
	// The whole scene: it goes back to its start as the take ends.
	assert.equal(bridgeBars(8, 8), 8);
	// Three bars of four: the scene starts again one bar after the take.
	assert.equal(bridgeBars(3, 4), 1);
	assert.equal(bridgeBars(1, 8), 1);
});

test('a cycle is heard where the scheduler counts from, and nowhere before it has ticked', () => {
	const clock = { cps: 0.5, latency: 0.1, num_ticks_since_cps_change: 3, num_cycles_at_cps_change: 2, seconds_at_cps_change: 10 };
	assert.equal(timeOfCycle(clock, 4), 14.1);
	assert.equal(timeOfCycle({ ...clock, num_ticks_since_cps_change: 0 }, 4), undefined);
});

test('what a take says while it goes on', () => {
	assert.equal(takeWords({ phase: 'count', bars: 4, at: 3 }), 'Starts in 3');
	assert.equal(takeWords({ phase: 'recording', bars: 4, at: 2 }), 'Recording bar 2 of 4');
	assert.equal(takeWords({ phase: 'recording', bars: 4, at: 9 }), 'Recording bar 4 of 4');
});

test('a message with a wrong shape is not one', () => {
	assert.ok(isToTake({ do: 'start', section: 0, bars: 4 }));
	assert.ok(!isToTake({ do: 'start', section: -1, bars: 4 }));
	assert.ok(!isToTake({ do: 'toString' }));
	assert.ok(isFromTake({ do: 'taken', wav: new Uint8Array(4), seconds: 2, bars: 1 }));
	assert.ok(!isFromTake({ do: 'taken', wav: 'x', seconds: 2, bars: 1 }));
	assert.ok(!isFromTake({ do: 'delay', seconds: 4 }));
	assert.ok(isTakeAsk({ do: 'record', chain: 1, section: 0 }));
	assert.ok(!isTakeAsk({ do: 'bars', bars: 1000 }));
});
