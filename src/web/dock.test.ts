import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Dock, DOCK_VIEWS, type DockView, groupsOf, hideView, LAYOUTS, moveLine, moveView, place, readDock, showView } from './dock.ts';

const BOX = { x: 0, y: 0, w: 1001, h: 601 };
const START = LAYOUTS.Default!;
const boxes = (dock: Dock) => Object.fromEntries(place(dock.tree, new Set(dock.hidden), BOX).groups.map(({ group, box }) => [group.views.join('+'), [box.x, box.y, box.w, box.h].map(Math.round)]));
const all = (dock: Dock) => groupsOf(dock.tree).flatMap((one) => one.views).sort();

test('every layout has every view once, and is read back as it was', () => {
	for (const [name, dock] of Object.entries(LAYOUTS)) {
		assert.deepEqual(all(dock), [...DOCK_VIEWS].sort(), name);
		assert.deepEqual(readDock(JSON.parse(JSON.stringify(dock)))?.hidden, dock.hidden, name);
	}
});

test('the default is the side, the song and the panel; a hidden view gives its place away', () => {
	assert.deepEqual(boxes(START), { 'browser+files': [0, 0, 260, 601], song: [261, 0, 740, 372], 'strdltn.devices+strdltn.mixer+strdltn.visuals+output': [261, 373, 740, 228] });
	const noSide = hideView(hideView(START, 'browser'), 'files');
	assert.deepEqual(boxes(noSide).song, [0, 0, 1001, 372]);
	assert.deepEqual(boxes(showView(noSide, 'files')).files, [0, 0, 260, 601]);
	assert.equal(hideView(START, 'song'), START);
});

test('a view goes beside, above and into the tabs of another', () => {
	const beside = moveView(START, 'session', 'song', 'right');
	assert.deepEqual(boxes(beside).session?.[1], 0);
	assert.ok(boxes(beside).session![0]! > boxes(beside).song![0]!);
	const above = moveView(START, 'strdltn.mixer', 'song', 'top');
	assert.ok(boxes(above)['strdltn.mixer']![1]! < boxes(above).song![1]!);
	const tabs = moveView(START, 'strdltn.mixer', 'browser', 'tabs');
	assert.ok('browser+files+strdltn.mixer' in boxes(tabs));
	for (const dock of [beside, above, tabs]) assert.deepEqual(all(dock), [...DOCK_VIEWS].sort());
});

test('a tab comes out of its own group, and what cannot be is left alone', () => {
	const out = moveView(START, 'strdltn.mixer', 'strdltn.mixer', 'right');
	assert.ok('strdltn.mixer' in boxes(out));
	assert.equal(moveView(START, 'browser', 'song', 'tabs'), START);
	assert.equal(moveView(START, 'song', 'browser', 'left'), START);
	assert.equal(moveView(out, 'strdltn.mixer', 'strdltn.mixer', 'left'), out);
});

test('many moves keep every view once, and the layout can still be read', () => {
	let dock = START;
	const sides = ['left', 'top', 'tabs', 'right', 'bottom'] as const;
	for (let i = 0; i < 400; i++) dock = moveView(dock, DOCK_VIEWS[(i * 7) % 9] as DockView, DOCK_VIEWS[(i * 5 + 3) % 9] as DockView, sides[i % 5]!);
	assert.deepEqual(all(dock), [...DOCK_VIEWS].sort());
	assert.ok(readDock(JSON.parse(JSON.stringify(dock))));
});

test('a line moves what is on both sides of it, and leaves the rest', () => {
	const line = place(START.tree, new Set(START.hidden), BOX).lines.find(({ dir }) => dir === 'row')!;
	assert.deepEqual(boxes(moveLine(START, line, 0.5))['browser+files'], [0, 0, 500, 601]);
	assert.equal(boxes(moveLine(START, line, 0))['browser+files']![2], 80);
});

test('under a finger the Browser is never narrower than its rows need, where there is room', () => {
	const wide = (w: number, least: number) => place(START.tree, new Set(START.hidden), { ...BOX, w }, least).groups.map(({ box }) => Math.round(box.w));
	assert.deepEqual(wide(1001, 280), [280, 720, 720]);
	assert.deepEqual(wide(1201, 280), wide(1201, 0));
	assert.deepEqual(wide(501, 280), wide(501, 0));
});

test('what is not a layout is not read', () => {
	for (const value of [undefined, {}, { tree: { views: ['song'], front: 'song' }, hidden: [] }, { ...START, hidden: ['x'] }, { tree: { dir: 'row', parts: [], shares: [] }, hidden: [] }]) assert.equal(readDock(value), undefined);
});
