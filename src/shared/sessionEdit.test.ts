import assert from 'node:assert/strict';
import test from 'node:test';
import { clipGesture, copyClip } from './clipEdit.ts';
import type { Lane } from './arrangement.ts';
import { type CellEdit, cellEditOf, cellGestures } from './sessionEdit.ts';

const lane: Lane = { chain: '$bass', clips: [], form: 'clips' };
const scene = { label: 'DROP', start: 4, cycles: 4 };
const clip = { kind: 'clip' as const, key: 'Deep' };
const SONG = 'const BASS = { Deep: "c2", High: "c4" }\n$bass: note("<Deep@8 High@4 ~@4>".pickRestart(BASS))\n';

/** The song after the gestures of `edit` in a scene, with what a copy among them kept. */
function run(code: string, edit: CellEdit, cell: Parameters<typeof cellGestures>[1], section: typeof scene | undefined, board?: ReturnType<typeof copyClip>) {
	const gestures = cellGestures(edit, cell, lane, section);
	assert.ok(Array.isArray(gestures));
	for (const gesture of gestures) {
		if (gesture.op === 'copy') board = copyClip(code, 0, gesture.start, gesture.bars, gesture.key);
		const result = clipGesture(code, 0, gesture, 16, board && 'text' in board ? board : undefined);
		assert.ok('code' in result, JSON.stringify(result));
		code = result.code;
	}
	return { code, board };
}

test('the keys of an edit', () => {
	const press = (key: string, ctrlKey = false) => cellEditOf({ key, ctrlKey, metaKey: false, altKey: false });
	assert.deepEqual([press('x', true), press('C', true), press('v', true), press('d', true), press('Delete'), press('x'), press('a', true)], ['cut', 'copy', 'paste', 'duplicate', 'delete', undefined, undefined]);
});

test('Delete takes a clip out of its scene, and out of the song with its last one', () => {
	const once = run(SONG, 'delete', clip, scene).code;
	assert.match(once, /<Deep@4 ~@4 High@4 ~@4>/);
	assert.match(once, /Deep: "c2"/);
	const gone = run(once, 'delete', clip, { ...scene, start: 0 }).code;
	assert.match(gone, /\{ High: "c4" \}/);
	assert.match(gone, /<~@8 High@4 ~@4>/);
	assert.match(run(SONG, 'delete', { kind: 'clip', key: 'High' }, { ...scene, start: 8 }).code, /\{ Deep: "c2" \}/);
});

test('a cut clip comes back under its name, as long as the scene it is pasted in', () => {
	const cut = run(SONG, 'cut', { kind: 'clip', key: 'High' }, { ...scene, start: 8 });
	const back = run(cut.code, 'paste', { kind: 'empty' }, { ...scene, start: 10, cycles: 6 }, cut.board).code;
	assert.match(back, /High: "c4"/);
	assert.match(back, /<Deep@8 ~@2 High@6>/);
});

test('a clip that no scene plays is cut and pasted by its name', () => {
	const song = SONG.replace('High@4', '~@4');
	const cut = run(song, 'cut', { kind: 'clip', key: 'High' }, undefined);
	assert.match(cut.code, /\{ Deep: "c2" \}/);
	assert.match(run(cut.code, 'paste', { kind: 'empty' }, undefined, cut.board).code, /High: "c4"/);
});

test('an empty cell has nothing to cut, and a part made by code says so', () => {
	assert.deepEqual(cellGestures('cut', { kind: 'empty' }, lane, scene), []);
	assert.ok('refused' in cellGestures('delete', { kind: 'code' }, { chain: '$x', clips: [], reason: 'made by code' }, scene));
});
