// Cases for textMemo.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textMemo } from './textMemo.ts';

test('the same text runs the function once and gives the same object', () => {
	const memo = textMemo((text) => ({ length: text.length }));
	const a = memo('abc');
	const b = memo('ab' + 'c');
	assert.equal(a, b);
	assert.deepEqual(memo.stats, { calls: 2, runs: 1 });
});

test('another text runs it again', () => {
	const memo = textMemo((text) => ({ text }));
	assert.notEqual(memo('a'), memo('b'));
	assert.equal(memo.stats.runs, 2);
});

test('an error is kept and thrown again without a new run', () => {
	const memo = textMemo((text: string) => {
		throw new Error(`bad ${text}`);
	});
	assert.throws(() => memo('x'), /bad x/);
	assert.throws(() => memo('x'), /bad x/);
	assert.equal(memo.stats.runs, 1);
});

test('the least recently used text goes first', () => {
	const memo = textMemo((text) => text.toUpperCase(), 2);
	memo('a');
	memo('b');
	memo('a');
	memo('c');
	memo('a');
	assert.equal(memo.stats.runs, 3);
	memo('b');
	assert.equal(memo.stats.runs, 4);
});
