import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newToken } from './token.ts';

test('a token fits in an address, and no two are the same', () => {
	const tokens = Array.from({ length: 50 }, newToken);
	for (const token of tokens) assert.match(token, /^[\w-]{32}$/);
	assert.equal(new Set(tokens).size, 50);
});
