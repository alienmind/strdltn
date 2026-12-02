// Cases for listSplice.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applySplice, spliceOf } from './listSplice.ts';

const check = (before: string[], after: string[]) => {
	const splice = spliceOf(before, after, after);
	assert.deepEqual(applySplice(before, splice), after);
	return splice;
};

test('items added in the middle are the only ones sent', () => {
	assert.deepEqual(check(['a', 'b', 'x', 'y'], ['a', 'b', 'c', 'd', 'x', 'y']), { start: 2, deleteCount: 0, items: ['c', 'd'] });
});

test('the same list sends nothing', () => {
	assert.deepEqual(check(['a', 'b'], ['a', 'b']), { start: 2, deleteCount: 0, items: [] });
});

test('changes, removals, empty lists and repeats', () => {
	check(['a', 'b', 'c'], ['a', 'z', 'c']);
	check(['a', 'b', 'c'], ['c']);
	check([], ['a']);
	check(['a'], []);
	check(['a', 'a', 'a'], ['a', 'a']);
	check(['a', 'b', 'a'], ['a', 'a', 'b', 'a']);
});
