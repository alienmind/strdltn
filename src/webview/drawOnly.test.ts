import assert from 'node:assert/strict';
import test from 'node:test';
import { DrawOnly } from './drawOnly.ts';

test('drawOnly: the scheduler keeps its own time until the engine sends a clock, then follows it', () => {
	let wall = 10_000;
	const draw = new DrawOnly(() => wall);
	const scheduler = { now: () => 3 };
	draw.follow(scheduler);
	assert.equal(scheduler.now(), 3);
	draw.setClock({ cycle: 74, cps: 0.5, at: 10_000 });
	assert.equal(scheduler.now(), 74);
	wall = 11_000;
	assert.equal(scheduler.now(), 74.5);
});
