import assert from 'node:assert/strict';
import test from 'node:test';
import { curveSpans, generatedClips, maskSpans } from './generatedClips.ts';

const sections = [
	{ label: 'INTRO', start: 0, cycles: 26 },
	{ label: 'VERSE', start: 26, cycles: 16 },
	{ label: 'BUILD', start: 42, cycles: 8 },
	{ label: 'DROP', start: 50, cycles: 54 },
];

const song = `setcps(.5)
$kick: s("bd*4")
$acid: n(irand(2).seg(16)).scale("f:phrygian")
  .mask(arrange([26, "0"], [16, "1"], [8, "0"], [42, "1"], [12, "0"])/*auto slider(1, 0, 1)*/)
  .lpenv(arrange([26, "1"], [78, "2"])/*auto slider(2, 1, 4)*/)
`;

test('curveSpans keeps the segments above 0, merged and widened to whole bars', () => {
	const hold = (cycles: number, value: number) => ({ cycles, from: value, to: value });
	assert.deepEqual(curveSpans([hold(26, 0), hold(16, 1), hold(8, 0), hold(42, 1), hold(12, 0)], 104), [
		{ start: 26, bars: 16 },
		{ start: 50, bars: 42 },
	]);
	// A ramp up from 0 counts from its start; two neighbours above 0 are one span; a half bar widens to the whole bar.
	assert.deepEqual(curveSpans([hold(2, 0), { cycles: 2, from: 0, to: 1 }, hold(2.5, 1), hold(1.5, 0)], 8), [{ start: 2, bars: 5 }]);
	// Cut at the song's end.
	assert.deepEqual(curveSpans([hold(4, 0), hold(10, 1)], 8), [{ start: 4, bars: 4 }]);
	assert.deepEqual(curveSpans([hold(8, 0)], 8), []);
});

test('maskSpans reads the mask curve of the part, and nothing for a part without one', () => {
	assert.deepEqual(maskSpans(song, 1, 104), [
		{ start: 26, bars: 16 },
		{ start: 50, bars: 42 },
	]);
	assert.equal(maskSpans(song, 0, 104), undefined);
	// A curve that waits in its comment (off) does not play: the part is not masked by it.
	assert.equal(maskSpans(song.replace('arrange([26, "0"], [16, "1"], [8, "0"], [42, "1"], [12, "0"])/*auto slider(1, 0, 1)*/', 'slider(1, 0, 1)/*auto off arrange([26, "0"], [78, "1"])*/'), 1, 104), undefined);
});

test('generatedClips: the mask runs as read-only clips, else one clip over the song', () => {
	const clips = generatedClips(song, 1, sections, 104);
	assert.deepEqual(
		clips.map((c) => [c.section, c.start, c.bars]),
		[
			[1, 26, 16],
			[3, 50, 42],
		],
	);
	assert.deepEqual(
		generatedClips(song, 0, sections, 104).map((c) => [c.start, c.bars]),
		[[0, 104]],
	);
	assert.deepEqual(generatedClips(song, 0, sections, 0), []);
});
