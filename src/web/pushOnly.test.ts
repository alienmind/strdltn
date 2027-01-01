import assert from 'node:assert/strict';
import test from 'node:test';
import { isPushOnly } from './pushOnlyAddress.ts';

test('the page is a Push at its own address, and with ?push at any', () => {
	assert.equal(isPushOnly({ hostname: 'push.strdltn.com', search: '' }), true);
	assert.equal(isPushOnly({ hostname: 'localhost', search: '?push' }), true);
	assert.equal(isPushOnly({ hostname: 'livecode.strdltn.com', search: '?x=push' }), false);
});
