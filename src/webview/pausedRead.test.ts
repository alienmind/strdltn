// Cases for pausedRead.ts: a place of the text now found in the last reading and back. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState } from '@codemirror/state';
import { PausedRead } from './pausedRead.ts';

const SONG = '$a: s("bd")\n$b: s("hh")\n';

function setup() {
	let reads = 0;
	const paused = new PausedRead((text) => (reads++, text.split('\n')), 250);
	const state = EditorState.create({ doc: SONG, extensions: paused.extension });
	return { paused, state, reads: () => reads };
}

test('Enter above a part: its line is found where it was read, the new line has none', () => {
	const { paused, state } = setup();
	const typed = state.update({ changes: { from: 0, insert: '\n' } }).state;
	assert.equal(paused.readLine(typed, 0), undefined);
	assert.equal(paused.readLine(typed, typed.doc.line(2).from), 0);
	assert.equal(paused.readLine(typed, typed.doc.line(3).from), 1);
	// The reading itself is still the old one.
	assert.equal(paused.value(typed)[0], '$a: s("bd")');
});

test('Enter at the end of a line: the empty line after it is new', () => {
	const { paused, state } = setup();
	const end = state.doc.line(1).to;
	const typed = state.update({ changes: { from: end, insert: '\n' } }).state;
	assert.equal(paused.readLine(typed, typed.doc.line(2).from), undefined);
	assert.equal(paused.readLine(typed, typed.doc.line(3).from), 1);
});

test('a line split in the middle: neither half is a line of the reading, the next line still is', () => {
	const { paused, state } = setup();
	const typed = state.update({ changes: { from: 4, insert: '\n' } }).state;
	assert.equal(paused.readLine(typed, typed.doc.line(1).from), undefined);
	assert.equal(paused.readLine(typed, typed.doc.line(2).from), undefined);
	assert.equal(paused.readLine(typed, typed.doc.line(3).from), 1);
});

test('typing inside a line or at its end keeps it the line it was', () => {
	const { paused, state } = setup();
	const end = state.doc.line(1).to;
	const typed = state.update({ changes: [{ from: 0, insert: '  ' }, { from: 5, insert: 'x' }, { from: end, insert: '.fast(2)' }] }).state;
	assert.equal(paused.readLine(typed, 0), 0);
	assert.equal(paused.readLine(typed, typed.doc.line(2).from), 1);
});

test('a place of the reading in the text now, and none once deleted', () => {
	const { paused, state } = setup();
	const end = state.doc.line(1).to;
	const typed = state.update({ changes: { from: 0, insert: '// x\n' } }).state;
	assert.equal(paused.toNow(typed, end), end + 5);
	const cut = typed.update({ changes: { from: 5, to: typed.doc.line(3).from } }).state;
	assert.equal(paused.toNow(cut, 3), undefined);
});

test('a reading makes the text now the text read, and reads it once', () => {
	const { paused, state, reads } = setup();
	assert.equal(paused.value(state).length, 3);
	const typed = state.update({ changes: { from: 0, insert: '\n' } }).state;
	assert.equal(paused.value(typed).length, 3);
	assert.equal(reads(), 1);
	const read = typed.update({ effects: paused.readNow() }).state;
	assert.equal(paused.value(read).length, 4);
	assert.equal(paused.readLine(read, 0), 0);
	assert.equal(reads(), 2);
});
