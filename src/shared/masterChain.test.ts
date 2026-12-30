import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextSlot, readChain, removePluginEdits, setPluginEdits } from './masterChain.ts';
import type { TextEdit } from './songHeader.ts';

const apply = (code: string, edits: TextEdit[]) => edits.reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
const SONG = '// @title Night drive\nsetcpm(30)\n$kick: s("bd*4")\n';
const cam = { slot: 1, name: 'DAWCamWeb', id: 'eu.alienmind.dawcamweb' };

test('a plugin goes after the leading comments and reads back', () => {
	const code = apply(SONG, setPluginEdits(SONG, cam));
	assert.equal(code, '// @title Night drive\n// @master 1 wclap "DAWCamWeb" id=eu.alienmind.dawcamweb\nsetcpm(30)\n$kick: s("bd*4")\n');
	assert.deepEqual(readChain(code), [cam]);
	assert.equal(apply('', setPluginEdits('', cam)), '// @master 1 wclap "DAWCamWeb" id=eu.alienmind.dawcamweb\n');
	assert.equal(apply('// a', setPluginEdits('// a', cam)), '// a\n// @master 1 wclap "DAWCamWeb" id=eu.alienmind.dawcamweb');
});

test('a state replaces the line of its slot, and the same line is no edit', () => {
	const code = apply(SONG, setPluginEdits(SONG, cam));
	const next = apply(code, setPluginEdits(code, { ...cam, state: 'V0RQMQ==' }));
	assert.deepEqual(readChain(next), [{ ...cam, state: 'V0RQMQ==' }]);
	assert.deepEqual(setPluginEdits(next, { ...cam, state: 'V0RQMQ==' }), []);
});

test('a second plugin follows the first, off is kept, and removing takes the line', () => {
	const eq = { slot: 2, name: 'EQ', id: 'com.example.eq', off: true };
	const one = apply(SONG, setPluginEdits(SONG, cam));
	const both = apply(one, setPluginEdits(one, eq));
	assert.deepEqual(readChain(both), [cam, eq]);
	assert.equal(nextSlot(readChain(both)), 3);
	assert.equal(apply(both, removePluginEdits(both, 2)), one);
	assert.equal(apply(one, removePluginEdits(one, 1)), SONG);
});

test('other formats, code and broken lines are not the chain; a slot counts once', () => {
	assert.deepEqual(readChain('// @master 1 vst3 "X" id=1\nx("// @master")\n// @master wclap "A" id=a\n'), []);
	assert.deepEqual(readChain('// @master 1 wclap "A" id=a\n// @master 1 wclap "B" id=b\n').map((p) => p.id), ['a']);
	assert.deepEqual(readChain('// @master 1 wclap "A" id=../../x\n'), []);
});
