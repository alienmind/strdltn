import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits } from './edits.ts';

test('edits on one text land together, inserts at one place in their order', () => {
	assert.equal(applyEdits('abc', [{ from: 2, to: 3, insert: 'C' }, { from: 0, to: 0, insert: '1' }, { from: 0, to: 0, insert: '2' }]), '12abC');
	assert.equal(applyEdits('abc', [{ from: 0, to: 2, insert: '' }, { from: 1, to: 3, insert: '' }]), undefined);
});
