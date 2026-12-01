import assert from 'node:assert/strict';
import test from 'node:test';
import { partAtLine, synthSwapEdit } from './synthSwap.ts';

const apply = (code: string, edit: { from: number; to: number; insert: string } | undefined) => {
	assert.ok(edit);
	return code.slice(0, edit.from) + edit.insert + code.slice(edit.to);
};

const song = '$bass: n("0 2 4").scale("f2:phrygian").s("sawtooth").lpf(400)\n$kick: s("bd*4").bank("tr909")\n$lead: note("c4 e4")\n';

test('an FM-1 synth on a melody part takes the place of its sound; the rest of the line stays', () => {
	assert.equal(apply(song, synthSwapEdit(song, 0, 'vibefm1:obervave')).split('\n')[0], '$bass: n("0 2 4").scale("f2:phrygian").s("vibefm1:obervave").lpf(400)');
});

test('a melody part with no sound of its own gets one at its end', () => {
	assert.equal(apply(song, synthSwapEdit(song, 2, 'fm1:s1vave')).split('\n')[2], '$lead: note("c4 e4").s("fm1:s1vave")');
});

test('a drum part is no melody: nothing is swapped', () => {
	assert.equal(synthSwapEdit(song, 1, 'vibefm1:obervave'), undefined);
});

test('the part under a line', () => {
	assert.equal(partAtLine(song, song.indexOf('bank')), 1);
	assert.equal(partAtLine(song, song.length), undefined);
});
