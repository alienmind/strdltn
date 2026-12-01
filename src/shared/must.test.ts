// Cases for must.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from './must.ts';

test('must gives the value, falsy ones too', () => {
	assert.equal(must([7][0]), 7);
	assert.equal(must(0), 0);
	assert.equal(must(''), '');
});

test('must throws with the name of what was missing', () => {
	assert.throws(() => must([][0], 'the first row'), /the first row is missing/);
});
