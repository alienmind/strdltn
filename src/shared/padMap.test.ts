import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { padNotes } from './gmDrums.ts';
import { drumRowFor, recordDrums } from './midiRecord.ts';
import { formatPads, padsEdits, parsePads, readPads } from './padMap.ts';
import { must } from './must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

test('the comment is read as sound=note words and written by note', () => {
	assert.deepEqual(parsePads('bd=36 sd=38 junk hh=300 oh=46'), { bd: 36, sd: 38, oh: 46 });
	assert.equal(formatPads({ sd: 40, bd: 36, hh: 42 }), 'bd=36 sd=40 hh=42');
});

test('without a comment the pads follow General MIDI; a mapped note is taken from the General MIDI sound', () => {
	assert.deepEqual(padNotes(['bd', 'tr909_sd:2', 'fx']), [36, 38, undefined]);
	assert.deepEqual(padNotes(['bd', 'sd', 'hh'], { sd: 36 }), [undefined, 36, 42]);
	assert.deepEqual(padNotes(['bd:3'], { bd: 48 }), [48]);
});

test('a note finds its row through the pads, else General MIDI, else the rows from C1', () => {
	const rows = ['bd', 'sd', 'hh'];
	assert.equal(drumRowFor(38, rows), 1);
	assert.equal(drumRowFor(36, rows, { sd: 36 }), 1);
	assert.equal(drumRowFor(60, rows, { hh: 60 }), 2);
	assert.equal(drumRowFor(37, rows), 1);
	assert.equal(drumRowFor(90, rows), undefined);
	const drums = { steps: 4, merged: false, rows: [{ sound: 'bd', hits: [0, 0, 0, 0] }, { sound: 'sd', hits: [0, 0, 0, 0] }] };
	const recorded = recordDrums(drums, [{ on: 1.5, pitch: 50, velocity: 100 }], { from: 0, start: 1, end: 2 }, false, { sd: 50 });
	assert.deepEqual(must(recorded.rows[1], 'rows[1]').hits, [0, 0, 1, 0]);
});

test('a pad mapped writes // @pads above the part, one note plays one pad', () => {
	const code = '// @color red\n$drums: s("bd sd")\n$hats: s("hh*8")\n';
	const one = apply(code, padsEdits(code, 0, 'bd', 40));
	assert.equal(one, '// @color red\n// @pads bd=40\n$drums: s("bd sd")\n$hats: s("hh*8")\n');
	assert.deepEqual(readPads(one, 0), { bd: 40 });
	const two = apply(one, padsEdits(one, 0, 'sd', 41));
	assert.match(two, /\/\/ @pads bd=40 sd=41\n\$drums/);
	// The note of bd given to sd: bd loses it. sd keeps one note.
	const moved = apply(two, padsEdits(two, 0, 'sd', 40));
	assert.match(moved, /\/\/ @pads sd=40\n\$drums/);
	assert.deepEqual(readPads(moved, 1), {});
	assert.ok('refused' in padsEdits(code, 5, 'bd', 40));
	assert.ok('refused' in padsEdits(code, 0, 'bd', 128));
});
