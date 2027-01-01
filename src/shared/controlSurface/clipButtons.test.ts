import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedClip, clipOfPart, emptyClip, launchedCycle, playsInSong } from './clipButtons.ts';
import { noteSteps, toggleNote } from './noteSteps.ts';
import { lengthTree, scaleTree } from './setupTree.ts';

const SONG = 'const BASS = { A: "c2", B: "<c2 eb2 g2 bb2>", C: "~" }\n$bass: note("<A@4 B@4>".pickRestart(BASS)).s("sawtooth")\n$drums: s("bd*4")\n';

const added = (song: string, column: number, clip: { text: string; code?: true }) => {
	const result = addedClip(song, column, clip, 'arrange');
	assert.ok('code' in result, JSON.stringify(result));
	return result;
};

test('New puts an empty clip in the part, as long as Fixed Length says', () => {
	const { code, key, order } = added(SONG, 0, { text: emptyClip('melody', 4) });
	assert.match(code, /D: "<~!4>"/);
	assert.deepEqual([key, order], ['D', [0, 1]]);
	assert.equal(emptyClip('drums', 4), '~', 'the rows of drums have a length each');
});

test('New on a part of one line makes that line its first clip, which plays on', () => {
	const { code, key } = added(SONG, 1, { text: '~' });
	assert.equal(key, 'B');
	assert.match(code, /const DRUMS = \{ Drums: "bd\*4", B: "~" \}/);
	assert.match(code, /s\("<Drums@\d+>"\.pickRestart\(DRUMS\)\)/);
});

test('Duplicate takes the text of the clip, or its code', () => {
	assert.deepEqual(clipOfPart(SONG, 0, 'B'), { text: '<c2 eb2 g2 bb2>' });
	assert.deepEqual(clipOfPart(SONG, 1, undefined), { text: 'bd*4' });
	const rows = 'const D = { A: stack("bd*4", "hh*8".rev()) }\n$d: s("<A@4>".pickRestart(D))\n';
	const clip = clipOfPart(rows, 0, 'A');
	assert.ok('text' in clip && clip.code);
	assert.match(added(rows, 0, clip).code, /B: stack\("bd\*4", "hh\*8"\.rev\(\)\)/);
	assert.ok('refused' in clipOfPart('$x: note(sine.segment(4))', 0, undefined));
});

test('a launched clip starts where its run does, one the song does not play at its start', () => {
	assert.deepEqual(['A', 'B', 'C'].map((key) => playsInSong(SONG, 0, key)), [true, true, false]);
	assert.deepEqual([launchedCycle(SONG, 0, 'B', undefined), launchedCycle(SONG, 0, 'C', undefined)], [0, 0]);
});

test('the notes of one pitch are steps, and a press puts one in or takes it out', () => {
	const note = { start: 1.25, length: 0.5, pitch: 48, velocity: 0.8, chance: 1 };
	assert.deepEqual(noteSteps([note, { ...note, pitch: 50, start: 0 }], 48, 2).flatMap((hit, step) => (hit ? [step] : [])), [20]);
	assert.deepEqual(toggleNote([note], 48, 20), []);
	assert.deepEqual(toggleNote([note], 48, 0), [{ start: 0, length: 0.0625, pitch: 48, velocity: 1, chance: 1 }, note]);
});

test('Scale keeps the key under another scale, and the scale under another key', () => {
	const [key, scale, layout] = scaleTree('g:phrygian', false);
	assert.deepEqual(key?.entries?.()[0]?.choice, { type: 'scale', value: 'c:phrygian' });
	assert.deepEqual(scale?.entries?.()[7]?.choice, { type: 'scale', value: 'g:harmonic:minor' });
	assert.deepEqual(layout?.choice, { type: 'chromatic', on: true });
	assert.deepEqual(lengthTree(4).map(({ label }) => label), ['1 bar', '2 bars', '4 bars', '8 bars']);
});
