import assert from 'node:assert/strict';
import test from 'node:test';
import { foldOrder, foldsNeeded } from './strip.ts';

/** Groups of these widths in a row of `room`: too long while what is left is wider. */
const row = (widths: number[], room: number) => (folded: number) => widths.slice(folded).reduce((sum, width) => sum + width, 0) > room;

test('a row folds as many groups as it must, and takes them back when there is room', () => {
	const widths = [100, 50, 40];
	assert.equal(foldsNeeded(0, 3, row(widths, 200)), 0);
	assert.equal(foldsNeeded(0, 3, row(widths, 95)), 1);
	assert.equal(foldsNeeded(0, 3, row(widths, 60)), 2);
	assert.equal(foldsNeeded(0, 3, row(widths, 10)), 3);
	assert.equal(foldsNeeded(3, 3, row(widths, 95)), 1);
	assert.equal(foldsNeeded(3, 3, row(widths, 200)), 0);
});

test('a row that fits is measured without a change that shows', () => {
	const asked: number[] = [];
	const widths = [100, 50];
	assert.equal(foldsNeeded(1, 2, (n) => (asked.push(n), row(widths, 60)(n))), 1);
	assert.deepEqual(asked, [1, 0]);
});

test('fewer groups than were folded before', () => {
	assert.equal(foldsNeeded(5, 2, () => true), 2);
	assert.equal(foldsNeeded(5, 2, () => false), 0);
});

test('Undo is the last to leave the row on a phone, and the names of the views are not in it', () => {
	assert.equal(foldOrder(true).at(-1), 'history');
	assert.ok(!foldOrder(true).includes('words'));
	assert.equal(foldOrder(false)[0], 'tools');
	assert.deepEqual([...foldOrder(false)].filter((one) => one !== 'words').sort(), [...foldOrder(true)].sort());
});
