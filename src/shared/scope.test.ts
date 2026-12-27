import assert from 'node:assert/strict';
import test from 'node:test';
import { isScopeCall, scopeWave } from './scope.ts';

test('a wave is cut to its points, keeping the largest sample of each stretch with its sign', () => {
	const samples = [0, 0.2, -0.9, 0.1, 0.5, 0.4, 0, 0];
	assert.deepEqual(scopeWave(samples, 4), [0.2, -0.9, 0.5, 0]);
});

test('a wave is rounded and kept inside -1 to 1', () => {
	assert.deepEqual(scopeWave([0.12345, 1.7], 2), [0.123, 1]);
	assert.equal(scopeWave(new Float32Array(2048)).length, 128);
});

test('the scope calls are known by name', () => {
	assert.ok(isScopeCall('_scope'));
	assert.ok(isScopeCall('scope'));
	assert.ok(isScopeCall('_tscope'));
	assert.ok(!isScopeCall('_pianoroll'));
});
