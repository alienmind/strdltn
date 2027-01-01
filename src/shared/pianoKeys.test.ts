import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampStart, pianoRow, pianoSize, pianoStart, scaleClasses } from './pianoKeys.ts';

test('a phone upright has two rows of an octave, sideways one of two', () => {
	assert.deepEqual(pianoSize(370, 480), { octaves: 1, rows: 2 });
	assert.deepEqual(pianoSize(640, 200), { octaves: 2, rows: 1 });
	assert.deepEqual(pianoSize(200, 100), { octaves: 1, rows: 1 });
	assert.deepEqual(pianoSize(3000, 600), { octaves: 4, rows: 2 });
});

test('a row goes from C to C, with the black keys between', () => {
	const row = pianoRow(48, 1);
	assert.deepEqual(row.filter((key) => !key.black).map((key) => key.pitch), [48, 50, 52, 53, 55, 57, 59, 60]);
	assert.deepEqual(row.filter((key) => key.black).map((key) => key.pitch), [49, 51, 54, 56, 58]);
	const last = row[7]!;
	assert.ok(Math.abs(last.left + last.width - 100) < 1e-9);
	assert.equal(pianoRow(108, 2).at(-1)!.pitch <= 127, true);
});

test('the keyboard starts where the notes are', () => {
	assert.equal(pianoStart([], 2), 48);
	assert.equal(pianoStart([36, 40, 43], 1), 36);
	assert.equal(pianoStart([55, 65], 2), 48);
	assert.equal(clampStart(-12, 2), 0);
	assert.equal(clampStart(120, 2), 96);
});

test('the keys of a scale', () => {
	const scale = scaleClasses({ root: 50, steps: [0, 2, 3, 5, 7, 8, 10] });
	assert.equal(scale?.root, 2);
	assert.deepEqual([...scale!.classes].sort((a, b) => a - b), [0, 2, 4, 5, 7, 9, 10]);
	assert.equal(scaleClasses(undefined), undefined);
});
