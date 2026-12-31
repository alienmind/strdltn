import assert from 'node:assert/strict';
import test from 'node:test';
import type { Clip, Lane } from './arrangement.ts';
import { clipProgress, columnsOn, columnState, runProgress } from './sessionColumn.ts';
import type { SessionCell } from './sessionGrid.ts';

const clip = (start: number, bars: number, key?: string): Clip => ({ section: 0, start, bars, density: [], notes: [], ticks: [], pitched: false, ...(key ? { key } : {}) });
const sections = [
	{ label: 'INTRO', start: 0, cycles: 4 },
	{ label: 'DROP', start: 4, cycles: 4 },
];
const bass: Lane = { chain: '$bass', clips: [clip(0, 4, 'A'), clip(4, 2, 'B')], form: 'clips', keys: ['A', 'B', 'C'] };
// INTRO plays A, DROP plays A too, C has a row of its own below the scenes.
const cells: SessionCell[] = [
	{ kind: 'clip', key: 'A' },
	{ kind: 'clip', key: 'A' },
	{ kind: 'clip', key: 'C' },
];

test('the cell of the scene that plays lights; a scene that waits shows its row', () => {
	assert.deepEqual(columnState(cells, { scene: 1, position: 5 }), { playing: 1, launched: false });
	assert.deepEqual(columnState(cells, { scene: 0, position: 1, queuedScene: 1 }), { playing: 0, queued: 1, launched: false });
	assert.deepEqual(columnState([{ kind: 'empty' }], { scene: 0, position: 1 }), { playing: -1, launched: false });
	assert.deepEqual(columnState(cells, { scene: -1, position: undefined }), { playing: -1, launched: false });
});

test('a clip launched by hand waits for its bar, then lights its row (the clicked one first); a stop waits as -2', () => {
	const own = { chain: '$bass', at: 2, clip: 'A' };
	assert.deepEqual(columnState(cells, { scene: 0, position: 1.5, own, ownRow: 1 }), { playing: 0, queued: 1, launched: true });
	assert.deepEqual(columnState(cells, { scene: 0, position: 2.5, own }), { playing: 0, launched: true });
	assert.deepEqual(columnState(cells, { scene: 0, position: 2.5, own: { ...own, clip: 'C' } }), { playing: 2, launched: true });
	assert.deepEqual(columnState(cells, { scene: 0, position: 1.5, own: { chain: '$bass', at: 2 } }), { playing: 0, queued: -2, launched: true });
	assert.deepEqual(columnState(cells, { scene: 0, position: 2.5, own: { chain: '$bass', at: 2 } }), { playing: -1, launched: true });
});

test('a section launched by hand lights its row', () => {
	const plain: SessionCell[] = [{ kind: 'section', filled: true }, { kind: 'section', filled: true }];
	assert.deepEqual(columnState(plain, { scene: 0, position: 3, own: { chain: '$drums', at: 2, section: 1 } }), { playing: 1, launched: true });
});

test("progress runs over the clip's run, or one bar for a clip launched with no run", () => {
	assert.equal(clipProgress(bass, 'A', undefined, 1, sections), 0.25);
	assert.equal(clipProgress(bass, 'B', { chain: '$bass', at: 2, clip: 'B' }, 3, sections), 0.5);
	assert.equal(clipProgress(bass, 'C', { chain: '$bass', at: 2, clip: 'C' }, 2.25, sections), 0.25);
	assert.equal(runProgress(bass, 5, sections), 0.5);
	assert.equal(runProgress(bass, 7, sections), 0);
});

test('a scene button stops the parts that play in its row, not those that leave it already', () => {
	const states = [{ playing: 1, launched: false }, { playing: 0, launched: true }, { playing: 1, queued: -2, launched: true }, { playing: 1, launched: true }, { playing: 1, queued: 0, launched: true }];
	assert.deepEqual(columnsOn(states, 1), [0, 3]);
	assert.deepEqual(columnsOn(states, 2), []);
	assert.deepEqual(columnsOn([], 0), []);
});
