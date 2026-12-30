import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { sha256, sha256Hex } from './sha256.ts';

test('the same as Node, at every length around a block', () => {
	for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
		const bytes = randomBytes(length);
		assert.equal(Buffer.from(sha256(bytes)).toString('hex'), createHash('sha256').update(bytes).digest('hex'), String(length));
	}
});

test('a text in hex', () => {
	assert.equal(sha256Hex('für'), createHash('sha256').update('für').digest('hex'));
});
