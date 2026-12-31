import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readChains } from './chains.ts';
import type { MidiInstrument } from './midiClip.ts';
import { pasteInstrument } from './midiPaste.ts';
import { partForm } from './partClips.ts';

const note = (start: number, pitch: number, channel = 1) => ({ start, end: start + 0.25, pitch, velocity: 100, channel });
const melody: MidiInstrument = { name: 'Bass 1', kind: 'melody', notes: [note(0, 36), note(1.5, 39)], from: 0, bars: 2 };
const drums: MidiInstrument = { name: 'Kit', kind: 'drums', notes: [note(0, 36, 10), note(0.5, 38, 10)], from: 0, bars: 1 };
const SONG = '// @length 8\n$lead: note("<A@4 ~@4>".pickRestart({ A: "c4" })).s("saw")\n$pad: stack(note("c"), note("e")) // keep\n';

function pasted(code: string, chain: number | undefined, to: number, instrument: MidiInstrument, total = 8) {
	const result = pasteInstrument(code, chain, to, instrument, total);
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result;
}

test('a melody goes into a melody part as a clip', () => {
	const result = pasted(SONG, 0, 4, melody);
	assert.equal(result.part, undefined);
	assert.equal(result.cut, 0);
	assert.match(result.code, /"<A@4 B@2 ~@2>"/);
});

test('a part made by code gets no clip: the notes become a new part in clip form', () => {
	const result = pasted(SONG, 1, 4, melody);
	assert.equal(result.part, 'bass1');
	assert.match(result.code, /\/\/ keep\n\$bass1: note\("<~@4 Bass1@2 ~@2>"\.pickRestart\(\{ Bass1: "[^"]+" \}\)\)\.s\("triangle"\)\n$/);
	const model = readChains(result.code);
	assert.ok(!('error' in model));
	assert.equal(model.chains.length, 3);
	assert.equal(partForm(result.code, 2).form, 'clips');
});

test('drums do not go into a melody part', () => {
	const result = pasted(SONG, 0, 0, drums);
	assert.equal(result.part, 'kit');
	assert.match(result.code, /\$kit: s\("<Kit ~@7>"/);
});

test('a clip is cut at the end of the song, and the cut is said', () => {
	const result = pasted(SONG, undefined, 7, melody);
	assert.equal(result.cut, 1);
	assert.match(result.code, /<~@7 Bass1>/);
});

test('a name in use gets a number, a name without letters is midi', () => {
	assert.equal(pasted(SONG, undefined, 0, { ...melody, name: 'Lead' }).part, 'lead2');
	assert.equal(pasted(SONG, undefined, 0, { ...melody, name: '12' }).part, 'midi');
});

test('a bar outside the song, no notes and a broken song are refused', () => {
	assert.ok('refused' in pasteInstrument(SONG, 0, 8, melody, 8));
	assert.ok('refused' in pasteInstrument(SONG, 0, 0, { ...melody, notes: [] }, 8));
	assert.ok('refused' in pasteInstrument('$a: note("c"', undefined, 0, melody, 8));
});
