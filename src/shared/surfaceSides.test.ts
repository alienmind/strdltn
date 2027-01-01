import assert from 'node:assert/strict';
import test from 'node:test';
import { dragged, lit, sideLayout } from './surfaceSides.ts';

const RATIO = 1048 / 878;

test('a tablet has a side left and right, upright above and below, and the Push gives up a little for them', () => {
	const tablet = sideLayout(1200, 750, RATIO);
	assert.equal(tablet.place, 'beside');
	assert.ok(tablet.side > 140 && Math.abs(tablet.width + 2 * tablet.side - 1200) < 1, JSON.stringify(tablet));
	const ipad = sideLayout(1024, 768, RATIO);
	assert.deepEqual([ipad.place, ipad.side], ['beside', 90]);
	assert.ok(ipad.width / RATIO > 768 * 0.9);
	assert.equal(sideLayout(750, 1200, RATIO).place, 'above');
});

test('a square place has no sides, and a wide one keeps them near', () => {
	assert.deepEqual(sideLayout(800, 680, RATIO), { place: 'none', width: 800, side: 0 });
	assert.equal(sideLayout(2400, 800, RATIO).side, 340);
});

test('a peak lights a bar from -60 dB to 0, and a drag keeps to the slider', () => {
	assert.deepEqual([lit(null), lit(-60), lit(-30), lit(3)], [0, 0, 0.5, 1]);
	assert.equal(dragged({ value: 0.5, min: 0, max: 1 }, 0.25), 0.75);
	assert.equal(dragged({ value: 0.5, min: 0, max: 1, step: 0.1 }, 0.27), 0.8);
	assert.equal(dragged({ value: 0.5, min: 0, max: 1 }, -2), 0);
});
