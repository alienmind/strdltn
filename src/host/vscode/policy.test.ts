import assert from 'node:assert/strict';
import { test } from 'node:test';
import { policyText } from './policy.ts';

test('a page without rules of its own runs one script and loads our own files', () => {
	assert.equal(policyText({}, 'vs:', 'abc'), "default-src 'none'; script-src 'nonce-abc'; style-src vs: 'unsafe-inline'; img-src vs: data:; font-src vs:");
});

test('a rule replaces the strict one, and a new directive is added', () => {
	const text = policyText({ 'img-src': "'self' https:", 'connect-src': "'self' https:" }, 'vs:', 'abc');
	assert.match(text, /img-src vs: https:;/);
	assert.match(text, /connect-src vs: https:$/);
	assert.doesNotMatch(text, /data:/);
});

test('a page with inline scripts gets no nonce, which would turn them off', () => {
	assert.match(policyText({ 'script-src': "'self' 'unsafe-inline' blob:" }, 'vs:', 'abc'), /script-src vs: 'unsafe-inline' blob:;/);
	assert.match(policyText({ 'script-src': "'self' 'unsafe-eval'" }, 'vs:', 'abc'), /script-src vs: 'unsafe-eval' 'nonce-abc';/);
});
