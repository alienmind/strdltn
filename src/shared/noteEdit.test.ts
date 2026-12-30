import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chop, joinNotes, moveNotes, neighbour, pasteNotes, type Picked, quantizeNotes, spanOf } from './noteEdit.ts';
import type { RollNote } from './pianoroll.ts';

const n = (start: number, length: number, pitch = 60): RollNote => ({ start, length, pitch, velocity: 0.8, chance: 1 });
const pick = (notes: RollNote[], ...selected: number[]): Picked => ({ notes, selected: new Set(selected) });
const said = ({ notes }: Picked) => notes.map(({ start, length, pitch }) => `${start}+${length} ${pitch}`).sort();

test('a chopped note is one piece a grid step, and joined again it is one', () => {
	const chopped = chop(pick([n(0, 0.5), n(0.5, 0.25, 62)], 0), 8);
	assert.deepEqual(said(chopped), ['0+0.125 60', '0.125+0.125 60', '0.25+0.125 60', '0.375+0.125 60', '0.5+0.25 62']);
	assert.equal(chopped.selected.size, 4);
	assert.deepEqual(said(joinNotes(chopped)), ['0+0.5 60', '0.5+0.25 62']);
	assert.deepEqual(said(joinNotes(pick([n(0.5, 0.25), n(1.25, 0.25)], 0, 1))), ['0.5+0.25 60', '1.25+0.25 60'], 'never over a bar line');
});

test('quantize takes all notes when none is picked', () => {
	assert.deepEqual(said(quantizeNotes(pick([n(0.13, 0.1), n(0.99, 0.125)]), 8, 1)), ['0.125+0.1 60', '0.875+0.125 60']);
	assert.deepEqual(said(quantizeNotes(pick([n(0.13, 0.1), n(0.4, 0.1)], 1), 8, 1)), ['0.13+0.1 60', '0.375+0.1 60']);
});

test('copies land behind the picked notes, and what does not fit stays out', () => {
	const from = pick([n(0, 0.25), n(0.25, 0.125, 64)], 0, 1);
	const { length } = spanOf(from.notes, 8);
	assert.equal(length, 0.375);
	const twice = pasteNotes(from, from.notes, 0.5, 1)!;
	assert.deepEqual(said(twice), ['0+0.25 60', '0.25+0.125 64', '0.5+0.25 60', '0.75+0.125 64']);
	assert.deepEqual([...twice.selected], [2, 3]);
	assert.equal(pasteNotes(from, from.notes, 1, 1), undefined);
});

test('moved notes keep their distance at the ends of the clip', () => {
	const two = pick([n(0.125, 0.125), n(0.5, 0.125)], 0, 1);
	assert.deepEqual(said(moveNotes(two, -0.5, 1)), ['0+0.125 60', '0.375+0.125 60']);
	assert.equal(neighbour(pick(two.notes, 0), 1), 1);
	assert.equal(neighbour(pick(two.notes), -1), 1);
});
