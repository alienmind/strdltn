import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PartMeters } from './partMeters.ts';

test('a level jumps to its peak and falls once nothing is heard', () => {
	const meters = new PartMeters();
	meters.feed([0, -30, null], 1000);
	assert.deepEqual(meters.levels([0, 1, 2, 3], 1000), [1, 0.5, 0, 0]);
	const [later = 1] = meters.levels([0], 2000);
	assert.ok(later < 1 && later > 0.5, `${later} after a second`);
	assert.deepEqual(meters.levels([0, 1], 10_000), [0, 0]);
});

test('a part that is not metered any more has no level', () => {
	const meters = new PartMeters();
	meters.feed([0, 0], 1000);
	meters.feed([0, undefined], 1000);
	assert.deepEqual(meters.levels([0, 1], 1000), [1, 0]);
});
