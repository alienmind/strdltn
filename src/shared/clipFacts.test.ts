import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipFacts, laneOfChain } from './clipFacts.ts';

const SONG = `// INTRO 4, DROP 4, OUTRO 4 = 12 bars
const BASS = { Low: "c2*4", High: "c3*4" }
const DRUMS = { Beat: "bd*4", Vox: "<vox ~@3>" }
$bass: note("<Low@8 High@4>".pickRestart(BASS)).s("sawtooth")
$drums: s("<Beat@4 Vox@8>".pickRestart(DRUMS))
$pads: s("pad")
$acid: n(irand(8).seg(16)).s("saw")
`;

test('a clip in the Arrangement may last to the end of the song, in the Session as long as its scene', () => {
	assert.deepEqual(clipFacts(SONG, 0, { clip: 'Low', bar: 5 })?.run, { start: 0, bars: 8, max: 12 });
	assert.deepEqual(clipFacts(SONG, 0, { clip: 'Low', bar: 4, scenes: true })?.run, { start: 4, bars: 4, max: 4 });
	assert.deepEqual(clipFacts(SONG, 0, { clip: 'High' })?.run, { start: 8, bars: 4, max: 4 });
});

test('how a clip is shown', () => {
	const look = (lane: number, asked = {}) => {
		const facts = clipFacts(SONG, lane, asked);
		return [facts?.look, facts?.sound];
	};
	assert.deepEqual(look(0, { clip: 'Low' }), ['notes', undefined]);
	assert.deepEqual(look(1, { clip: 'Beat' }), ['steps', undefined]);
	assert.deepEqual(look(1, { clip: 'Vox' }), ['sample', 'vox']);
	assert.deepEqual(look(2), ['sample', 'pad']);
	assert.deepEqual(look(3, { generated: true }), ['code', undefined]);
	assert.equal(clipFacts(SONG, 9, {}), undefined);
	assert.equal(laneOfChain(SONG, 1), 1);
});

test('where the string of a clip is in the code', () => {
	const textOf = (lane: number, asked = {}) => {
		const at = clipFacts(SONG, lane, asked)?.text;
		return at && SONG.slice(at.from, at.to);
	};
	assert.equal(textOf(0, { clip: 'High' }), 'c3*4');
	assert.equal(textOf(2), 'pad');
	assert.equal(textOf(3), undefined);
});
