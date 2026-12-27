import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteCounts, noteDifference } from './sameNotes.ts';

const at = (begin: number, value: unknown) => ({ begin, end: begin + 1, value });

test('the order of notes and keys, and our own keys, make no difference', () => {
	const a = noteCounts([at(0, { note: 'c', gain: 0.5, strdltnChain: '$a' }), at(1, 'bd')]);
	const b = noteCounts([at(1, 'bd'), at(0, { gain: 0.1 + 0.4, note: 'c', strdltnChain: '$b' })]);
	assert.equal(noteDifference(a, b), 0);
});

test('a note more, a note moved and a value changed are counted', () => {
	const song = noteCounts([at(0, 'bd'), at(0, 'bd')]);
	assert.equal(noteDifference(song, noteCounts([at(0, 'bd')])), 1);
	assert.equal(noteDifference(song, noteCounts([at(0, 'bd'), at(0.5, 'bd')])), 2);
	assert.equal(noteDifference(noteCounts([at(0, { s: 'bd', gain: 1 })]), noteCounts([at(0, { s: 'bd', gain: 0.9 })])), 2);
});

test('notes are counted into one map over several calls', () => {
	const counts = noteCounts([at(0, 'bd')]);
	noteCounts([at(1, 'bd')], counts);
	assert.equal(noteDifference(counts, noteCounts([at(0, 'bd'), at(1, 'bd')])), 0);
});
