import assert from 'node:assert/strict';
import test from 'node:test';
import type { Clip } from './arrangement.ts';
import { clipsIn, splitsAt, wholeClips } from './clipSpan.ts';

const clip = (start: number, bars: number): Clip => ({ section: 0, start, bars, density: [], notes: [], ticks: [], pitched: false });
const CLIPS = [clip(0, 4), clip(4, 4), clip(12, 4)];

test('the clips under a span, and the bars they take together', () => {
	assert.equal(clipsIn(CLIPS, { start: 3, bars: 2 }).length, 2);
	assert.equal(clipsIn(CLIPS, { start: 8, bars: 4 }).length, 0);
	assert.deepEqual(wholeClips(CLIPS, { start: 3, bars: 2 }), { start: 0, bars: 8 });
	assert.equal(wholeClips(CLIPS, { start: 8, bars: 4 }), undefined);
});

test('a split cuts at the cursor or at both ends of a span, inside a clip only', () => {
	assert.deepEqual(splitsAt(CLIPS, 2), [2]);
	assert.deepEqual(splitsAt(CLIPS, 4), []);
	assert.deepEqual(splitsAt(CLIPS, 2, { start: 1, bars: 5 }), [6, 1]);
	assert.deepEqual(splitsAt(CLIPS, 2, { start: 0, bars: 4 }), [2], 'the span is one whole clip: the cursor in it counts');
	assert.deepEqual(splitsAt(CLIPS, undefined), []);
});
