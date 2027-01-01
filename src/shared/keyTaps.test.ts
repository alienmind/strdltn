import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type KeyTap, playedNotes, released } from './keyTaps.ts';

const CLIP = { from: 0, cycles: 1, snap: 16, cps: 0.5 };
const places = (taps: KeyTap[], clip = CLIP) => playedNotes(taps, clip).map(({ pitch, start, length }) => [pitch, start * 16, length * 16]);

test('keys over a playing song are notes where they were heard, as long as they were held', () => {
	const taps: KeyTap[] = [{ pitch: 60, at: 0, cycle: 4.01, off: 500, offCycle: 4.26 }, { pitch: 64, at: 1000, cycle: 4.49, off: 1100, offCycle: 4.56 }];
	assert.deepEqual(places(taps), [[60, 0, 4], [64, 8, 1]]);
	assert.deepEqual(places(taps, { ...CLIP, from: 3, cycles: 2 }), [[60, 16, 4], [64, 24, 1]], 'counted from the first bar shown');
});

test('with the song stopped the first key is the first step, at the tempo of the hand', () => {
	const taps: KeyTap[] = [60, 62, 64, 65].map((pitch, i) => ({ pitch, at: 1000 + i * 450, off: 1000 + i * 450 + 225 }));
	assert.deepEqual(places(taps), [[60, 0, 2], [62, 4, 2], [64, 8, 2], [65, 12, 2]]);
});

test('only the last bars count, as many as the clip shows', () => {
	const taps: KeyTap[] = [0, 1, 2].map((bar) => ({ pitch: 60 + bar, at: bar * 2000, cycle: bar, off: bar * 2000 + 250, offCycle: bar + 0.125 }));
	assert.deepEqual(places(taps), [[62, 0, 2]]);
	assert.deepEqual(places(taps, { ...CLIP, cycles: 2 }), [[62, 0, 2], [61, 16, 2]]);
});

test('a chord keeps all its notes, and a key that is held is a step long', () => {
	assert.deepEqual(places([{ pitch: 60, at: 0 }, { pitch: 64, at: 4 }, { pitch: 67, at: 8 }]), [[67, 0, 1], [64, 0, 1], [60, 0, 1]]);
	assert.deepEqual(places([]), []);
});

test('letting a key go ends its last press', () => {
	const taps = released([{ pitch: 60, at: 0, off: 10 }, { pitch: 60, at: 20 }, { pitch: 62, at: 30 }], 60, 40, 2);
	assert.deepEqual(taps, [{ pitch: 60, at: 0, off: 10 }, { pitch: 60, at: 20, off: 40, offCycle: 2 }, { pitch: 62, at: 30 }]);
	assert.deepEqual(released(taps, 99, 50), taps);
});
