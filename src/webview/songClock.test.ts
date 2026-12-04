// Cases for songClock.ts: a silent webview takes the engine page's time and posts none of its own. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EngineClock } from '../shared/engineEvents.ts';
import { type ClockScheduler, SongClock } from './songClock.ts';

function setup(silent: boolean) {
	let wall = 10_000;
	const posted: EngineClock[] = [];
	const scheduler: ClockScheduler = { started: true, cps: 0.5, now: () => 3 };
	const clock = new SongClock({ silent: () => silent, scheduler: () => scheduler, post: (c) => posted.push(c), wallNow: () => wall });
	clock.follow(scheduler);
	return { clock, scheduler, posted, advance: (ms: number) => (wall += ms) };
}

test('a silent webview follows the page clock by the wall clock', () => {
	const { clock, scheduler, advance } = setup(true);
	assert.equal(scheduler.now(), 3, 'its own time until the page clock comes');
	clock.setEngineClock({ cycle: 8, cps: 0.5, at: 10_000 });
	advance(1000);
	assert.equal(scheduler.now(), 8.5);
	clock.stopped();
	assert.equal(scheduler.now(), 3, 'after a stop, its own time again');
});

test('a playing webview keeps its own time and posts it, at most every 400 ms when asked on each frame', () => {
	const { clock, scheduler, posted, advance } = setup(false);
	clock.setEngineClock({ cycle: 8, cps: 0.5, at: 10_000 });
	assert.equal(scheduler.now(), 3);
	clock.post();
	clock.postIfDue();
	advance(400);
	clock.postIfDue();
	assert.deepEqual(posted, [
		{ cycle: 3, cps: 0.5, at: 10_000 },
		{ cycle: 3, cps: 0.5, at: 10_400 },
	]);
});

test('a silent webview posts no clock and asks for no ticks', () => {
	const { clock, posted } = setup(true);
	clock.post();
	assert.deepEqual(posted, []);
	assert.equal(clock.timers.setInterval(() => assert.fail('ticked')), undefined);
});

test('the page clock comes as an engineClock message', () => {
	const { clock, scheduler } = setup(true);
	assert.equal(clock.message({ type: 'engineClock', clock: { cycle: 2, cps: 1, at: 10_000 } }), true);
	assert.equal(scheduler.now(), 2);
	assert.equal(clock.message({ type: 'clock', cycle: 2, cps: 1, at: 10_000 }), false);
});
