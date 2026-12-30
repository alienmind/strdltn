import assert from 'node:assert/strict';
import test from 'node:test';
import { HALF_LIFE, hitOf, keepMetered, stepLevels } from './meterLevels.ts';

test('meterLevels: a hit is its gain times velocity, clamped, on its part', () => {
	assert.deepEqual(hitOf({ s: 'bd', gain: 0.5, velocity: 0.5, k: 'drums' }, 'k', 2), { chain: 'drums', at: 2, level: 0.25 });
	assert.equal(hitOf({ gain: 9 }, 'k', 0)?.level, 1.5);
	assert.equal(hitOf({ gain: 'x' }, 'k', 0)?.level, 1);
	assert.equal(hitOf(3, 'k', 0), undefined);
});

test('meterLevels: a due hit lifts its part, a future one waits', () => {
	const levels = new Map<string, number>();
	const rest = stepLevels(levels, [{ chain: 'a', at: 1, level: 0.8 }, { chain: 'b', at: 5, level: 1 }], 1, 0);
	assert.equal(levels.get('a'), 0.8);
	assert.equal(levels.has('b'), false);
	assert.deepEqual(rest, [{ chain: 'b', at: 5, level: 1 }]);
});

test('meterLevels: a level halves after one half-life', () => {
	const levels = new Map([['a', 1]]);
	stepLevels(levels, [], 1 + HALF_LIFE, 1);
	assert.ok(Math.abs((levels.get('a') ?? 0) - 0.5) < 1e-9);
});

test('meterLevels: a part no longer metered does not come back with a note already on its way', () => {
	const levels = new Map([['a', 1], ['b', 1]]);
	const pending = keepMetered(levels, [{ chain: 'a', at: 2, level: 1 }, { chain: 'b', at: 2, level: 1 }], (chain) => chain === 'a');
	stepLevels(levels, pending, 3, 1);
	assert.deepEqual([...levels.keys()], ['a']);
});
