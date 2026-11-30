import assert from 'node:assert/strict';
import test from 'node:test';
import type { Clip, Lane } from './arrangement.ts';
import { cellOf, clipColumnState, clipProgress, codeColumnState, gridRows, runProgress } from './sessionColumn.ts';

const clip = (start: number, bars: number, key?: string): Clip => ({ section: 0, start, bars, density: [], notes: [], ticks: [], pitched: false, ...(key ? { key } : {}) });
const sections = [
	{ label: 'INTRO', start: 0, cycles: 4 },
	{ label: 'DROP', start: 4, cycles: 4 },
];
const bass: Lane = { chain: '$bass', clips: [clip(0, 4, 'A'), clip(4, 2, 'B')], form: 'clips', keys: ['A', 'B', 'C'] };
const drums: Lane = { chain: '$drums', clips: [{ ...clip(4, 4), section: 1 }] };

test('a part in clip form has a cell per clip, the others a cell per section', () => {
	assert.equal(gridRows(sections, [bass, drums]), 3);
	assert.deepEqual(cellOf(bass, sections, 1), { kind: 'clip', key: 'B' });
	assert.deepEqual(cellOf(bass, sections, 3), { kind: 'empty' });
	assert.deepEqual(cellOf(drums, sections, 0), { kind: 'section', filled: false });
	assert.deepEqual(cellOf(drums, sections, 1), { kind: 'section', filled: true });
	assert.deepEqual(cellOf(drums, sections, 2), { kind: 'empty' });
});

test('the clip of the run at the song position plays; a scene that waits shows the clip of its first bar', () => {
	assert.deepEqual(clipColumnState(bass, sections, undefined, 1.5), { playing: 0, launched: false });
	assert.deepEqual(clipColumnState(bass, sections, undefined, 4.5, 1), { playing: 1, queued: 1, launched: false });
	assert.deepEqual(clipColumnState(bass, sections, undefined, 6.5), { playing: -1, launched: false });
});

test('a clip launched by hand waits for its bar, then plays; a stop waits as -2', () => {
	const own = { chain: '$bass', at: 2, clip: 'C' };
	assert.deepEqual(clipColumnState(bass, sections, own, 1.5), { playing: 0, queued: 2, launched: true });
	assert.deepEqual(clipColumnState(bass, sections, own, 2.5), { playing: 2, launched: true });
	assert.deepEqual(clipColumnState(bass, sections, { chain: '$bass', at: 2 }, 1.5), { playing: 0, queued: -2, launched: true });
});

test('progress runs over the clip\'s run, or one bar for a clip launched with no run', () => {
	assert.equal(clipProgress(bass, 'A', undefined, 1, sections), 0.25);
	assert.equal(clipProgress(bass, 'B', { chain: '$bass', at: 2, clip: 'B' }, 3, sections), 0.5);
	assert.equal(clipProgress(bass, 'C', { chain: '$bass', at: 2, clip: 'C' }, 2.25, sections), 0.25);
});

test('a part made by code has one read-only cell, which plays while the song is inside one of its clips', () => {
	const acid: Lane = { chain: '$acid', clips: [clip(2, 4)], generated: true, reason: 'the part is built by code (n), not from one string' };
	assert.equal(gridRows(sections, [acid]), 2);
	assert.deepEqual(cellOf(acid, sections, 0), { kind: 'code' });
	assert.deepEqual(cellOf(acid, sections, 1), { kind: 'empty' });
	assert.deepEqual(codeColumnState(acid, sections, 3), { playing: 0, launched: false });
	assert.deepEqual(codeColumnState(acid, sections, 7), { playing: -1, launched: false });
	assert.deepEqual(codeColumnState(acid, sections, undefined), { playing: -1, launched: false });
	assert.equal(runProgress(acid, 3, sections), 0.25);
});
