import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearest } from './nearest.ts';

test('the nearest name, or none when all are far', () => {
	assert.equal(nearest('sawtoth', ['sine', 'sawtooth', 'square']), 'sawtooth');
	assert.equal(nearest('raeo', ['room', 'rate']), undefined);
	assert.equal(nearest('Gian', ['gain', 'pan']), 'gain');
	assert.equal(nearest('noet', ['net', 'note']), 'note');
	assert.equal(nearest('zzz', ['gain']), undefined);
});
