import assert from 'node:assert/strict';
import test from 'node:test';
import type { Clip, Lane } from './arrangement.ts';
import { cellOf, columnCells, keyRow, pressCell, sessionRows, unusedKeys } from './sessionGrid.ts';

const clip = (start: number, bars: number, key?: string, section = 0): Clip => ({ section, start, bars, density: [], notes: [], ticks: [], pitched: false, ...(key ? { key } : {}) });
const sections = [
	{ label: 'INTRO', start: 0, cycles: 4 },
	{ label: 'VERSE', start: 4, cycles: 4 },
	{ label: 'OUTRO', start: 8, cycles: 4 },
];
// A runs over INTRO and VERSE, ~ in OUTRO; C and D have no run.
const bass: Lane = { chain: '$bass', clips: [clip(0, 8, 'A')], form: 'clips', keys: ['A', 'C', 'D'] };
// Out is the 3rd key of one part and the 1st of the other: both show on the OUTRO row.
const lead: Lane = { chain: '$lead', clips: [clip(0, 4, 'X'), clip(4, 4, 'Y'), clip(8, 4, 'Out')], form: 'clips', keys: ['Out', 'X', 'Y'] };
const hats: Lane = { chain: '$hats', clips: [clip(0, 4, 'Z'), clip(8, 4, 'Out')], form: 'clips', keys: ['Z', 'Out', 'C'] };
const drums: Lane = { chain: '$drums', clips: [clip(4, 4, undefined, 1)], form: 'plain' };
const acid: Lane = { chain: '$acid', clips: [clip(2, 4)], generated: true, reason: 'the part is built by code (n), not from one string' };

test('rows are the scenes, then one row per key that no scene plays', () => {
	const rows = sessionRows(sections, [bass, lead, hats, drums, acid]);
	assert.deepEqual(rows, [{ label: 'INTRO', section: 0 }, { label: 'VERSE', section: 1 }, { label: 'OUTRO', section: 2 }, { label: 'C' }, { label: 'D' }]);
	assert.deepEqual(unusedKeys(bass, sections), ['C', 'D']);
	assert.deepEqual(unusedKeys(drums, sections), []);
});

test('a part in clip form shows the key of its run in each scene, ~ is an empty slot', () => {
	const rows = sessionRows(sections, [bass, lead, hats]);
	assert.deepEqual(columnCells(bass, sections, rows).map((c) => (c.kind === 'clip' ? c.key : c.kind)), ['A', 'A', 'empty', 'C', 'D']);
	assert.deepEqual(columnCells(lead, sections, rows)[2], { kind: 'clip', key: 'Out' });
	assert.deepEqual(columnCells(hats, sections, rows).map((c) => (c.kind === 'clip' ? c.key : c.kind)), ['Z', 'empty', 'Out', 'C', 'empty']);
});

test('a plain part has a cell per scene; a part made by code a code cell where it plays', () => {
	assert.deepEqual(cellOf(drums, sections, { label: 'VERSE', section: 1 }), { kind: 'section', filled: true });
	assert.deepEqual(cellOf(drums, sections, { label: 'INTRO', section: 0 }), { kind: 'section', filled: false });
	assert.deepEqual(cellOf(drums, sections, { label: 'C' }), { kind: 'empty' });
	assert.deepEqual(columnCells(acid, sections, sessionRows(sections, [acid])).map((c) => c.kind), ['code', 'code', 'empty']);
});

test('the row of a launched clip is the clicked one when it holds the key, else the first', () => {
	const cells = columnCells(bass, sections, sessionRows(sections, [bass]));
	assert.equal(keyRow(cells, 'A'), 0);
	assert.equal(keyRow(cells, 'A', 1), 1);
	assert.equal(keyRow(cells, 'D', 0), 4);
	assert.equal(keyRow(cells, 'Q'), -1);
});

test('a press on a cell loops it, and stops it when it plays, launched by hand or by its scene', () => {
	const filled = { kind: 'section', filled: true } as const;
	const a = { kind: 'clip', key: 'A' } as const;
	assert.deepEqual(pressCell(filled, 1), { section: 1 });
	assert.equal(pressCell({ kind: 'section', filled: false }, 0), 'stop');
	assert.equal(pressCell(undefined, 0), 'empty');
	for (const launched of [true, false]) {
		assert.equal(pressCell(filled, 1, { playing: 1, launched }), 'stop');
		assert.equal(pressCell(a, 1, { playing: 1, launched }), 'stop');
		assert.deepEqual(pressCell(a, 0, { playing: 1, launched }), { clip: 'A' });
	}
});

test('a press on a cell that waits takes it back', () => {
	const a = { kind: 'clip', key: 'A' } as const;
	assert.equal(pressCell(a, 1, { playing: 0, queued: 1, launched: true }), 'stop');
	assert.deepEqual(pressCell(a, 1, { playing: 1, queued: -2, launched: true }), { clip: 'A' }, 'it was about to stop');
	assert.deepEqual(pressCell(a, 1, { playing: 1, queued: 0, launched: true }), { clip: 'A' }, 'another clip was about to play');
	assert.equal(pressCell({ kind: 'code' }, 0), 'code');
});
