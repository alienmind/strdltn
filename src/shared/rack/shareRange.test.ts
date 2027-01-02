import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rangeOfCard, tapRange } from './shareRange.ts';

test('taps pick neighbouring calls', () => {
	assert.deepEqual(tapRange(undefined, 2), { first: 2, last: 2 });
	assert.deepEqual(tapRange({ first: 2, last: 2 }, 4), { first: 2, last: 4 });
	assert.deepEqual(tapRange({ first: 2, last: 4 }, 0), { first: 0, last: 4 });
	assert.deepEqual(tapRange({ first: 0, last: 4 }, 0), { first: 1, last: 4 });
	assert.deepEqual(tapRange({ first: 1, last: 4 }, 4), { first: 1, last: 3 });
	assert.deepEqual(tapRange({ first: 1, last: 4 }, 2), { first: 1, last: 2 });
	assert.equal(tapRange({ first: 2, last: 2 }, 2), undefined);
});

test('a card stands for all from its first to its last call', () => {
	const calls = ['s', 'lpf', 'room', 'lpf'].map((card) => ({ card }));
	assert.deepEqual(rangeOfCard(calls, 'lpf'), { first: 1, last: 3 });
	assert.equal(rangeOfCard(calls, 'delay'), undefined);
});
