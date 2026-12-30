import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addRow, type Drums, removeRow, writeDrums } from './steps.ts';

const DRUMS: Drums = { steps: 4, merged: false, rows: [{ sound: 'bd', hits: [1, 1, 1, 1] }, { sound: 'sd', hits: [0, 1, 0, 1] }] };

test('a new row plays its sound on the first step, a removed one leaves the string', () => {
	const more = addRow(DRUMS, 'hh');
	assert.deepEqual(more.rows[2], { sound: 'hh', hits: [1, 0, 0, 0] });
	assert.match(writeDrums(more), /, hh/);
	assert.deepEqual(removeRow(more, 1).rows.map(({ sound }) => sound), ['bd', 'hh']);
	assert.equal(writeDrums(removeRow(DRUMS, 1)), writeDrums({ ...DRUMS, rows: DRUMS.rows.slice(0, 1) }));
});
