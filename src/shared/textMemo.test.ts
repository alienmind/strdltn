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
	const memo = textMemo((text) => text.toUpperCase(), { size: 2 });
	memo('a');
	memo('b');
	memo('a');
	memo('c');
	memo('a');
	assert.equal(memo.stats.runs, 3);
	memo('b');
	assert.equal(memo.stats.runs, 4);
});

test('a shared result is frozen under the unit tests, deeply', () => {
	const memo = textMemo((text) => ({ list: [{ text }] }), { shared: true });
	const value = memo('a');
	assert.ok(Object.isFrozen(value));
	assert.ok(Object.isFrozen(value.list[0]));
	assert.throws(() => {
		(value.list as { text: string }[]).push({ text: 'b' });
	}, TypeError);
});

test('a result that is not shared is left as it is', () => {
	const memo = textMemo((text) => ({ text }));
	assert.ok(!Object.isFrozen(memo('a')));
});
