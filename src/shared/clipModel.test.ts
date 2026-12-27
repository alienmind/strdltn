import assert from 'node:assert/strict';
import test from 'node:test';
import { readClipSource } from './clip.ts';
import { buildClipModel } from './clipModel.ts';
import { withSongScale } from './songScale.ts';

function build(text: string, rows: string[] = []) {
	const source = withSongScale(text, readClipSource(text, 0)!);
	return buildClipModel({ song: 'a.strudel', text, source, from: 0, cycles: 1, rows });
}

test('a part that follows the song scale shows its rows and offers the song scale', () => {
	const { model } = build('const SCALE = "c:minor"\n$a: n("0 2").scale(SCALE)');
	assert.equal(model.editable, true);
	assert.equal(model.melody?.style, 'degrees');
	assert.equal(model.scale, 'c:minor');
	assert.deepEqual(model.scaleSteps, { root: 48, steps: [0, 2, 3, 5, 7, 8, 10] });
	assert.equal(model.songScale, 'c:minor');
	assert.equal(model.followsSong, true);
	assert.equal(build('$a: note("c3")').model.songScale, undefined);
});

test('drum rows the editor showed stay, empty', () => {
	const { model, rows } = build('$d: s("bd*4")', ['bd', 'sd']);
	assert.deepEqual(rows, ['bd', 'sd']);
	assert.deepEqual(model.drums?.rows.map((r) => r.sound), ['bd', 'sd']);
});

test('the step sequencer shows the empty rows of // @drums, as the Rack does', () => {
	const { model } = build('// @drums sd hh\n$d: s("bd*4")');
	assert.deepEqual(model.drums?.rows.map((r) => [r.sound, r.hits.some((h) => h > 0)]), [['bd', true], ['sd', false], ['hh', false]]);
});
