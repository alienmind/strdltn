// C6: a clip copied from a melody part is not pasted into a drum part, and the toolbar says why.
import assert from 'node:assert/strict';
import test from 'node:test';
import { type CopiedClip, clipGesture, copyClip } from './clipEdit.ts';

function copied(code: string, chain: number, start: number, bars: number): CopiedClip {
	const clip = copyClip(code, chain, start, bars);
	if ('refused' in clip) throw new Error(clip.refused);
	return clip;
}

const SONG = 'setcpm(120/4)\n// @length 8\n$bass: note("c2 eb2 g2 bb2").s("sawtooth").lpf(800)\n$drums: s("bd*4, hh*8")\n';

test('C6: a melody clip pasted into a drums part is refused, with the reason the toolbar shows', () => {
	const result = clipGesture(SONG, 1, { op: 'paste', to: 2 }, 8, copied(SONG, 0, 0, 2));
	assert.deepEqual(result, { refused: 'a melody clip does not go into a drums part' });
});

test('C6: the same paste into another melody part is written', () => {
	const song = `${SONG}$lead: note("c4 e4").s("square")\n`;
	const result = clipGesture(song, 2, { op: 'paste', to: 2 }, 8, copied(song, 0, 0, 2));
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	assert.match(result.code, /const LEAD = \{ Lead: "c4 e4", B: "c2 eb2 g2 bb2" \}/);
});
