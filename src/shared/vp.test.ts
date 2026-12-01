import assert from 'node:assert/strict';
import test from 'node:test';
import { readChains } from './chains.ts';
import { must } from './must.ts';
import { vpParamIndex } from './deviceParams.ts';
import { deviceChain, vpConstName, vpSliderEdits } from './vp.ts';

const params = [
	{ index: 0, id: 'a_cutoff', name: 'A Cutoff', min: 0, max: 127, def: 100, unit: '', steps: 128 },
	{ index: 1, id: 'a_resonance', name: 'A Resonance', min: 0, max: 127, def: 0, unit: '', steps: 0 },
];

const apply = (code: string, edits: { from: number; to: number; insert: string }[]) =>
	[...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);

test('.vp names a parameter by index, id or name', () => {
	assert.equal(vpParamIndex(params, 1), 1);
	assert.equal(vpParamIndex(params, '1'), 1);
	assert.equal(vpParamIndex(params, 'A_CUTOFF'), 0);
	assert.equal(vpParamIndex(params, 'a resonance'), 1);
	assert.equal(vpParamIndex(params, 'nope'), -1);
	assert.equal(vpParamIndex(params, 7), -1);
});

test('a constant name is unique in the code', () => {
	assert.equal(vpConstName('', 'pad', 'a_cutoff'), 'PAD_A_CUTOFF');
	assert.equal(vpConstName('const PAD_A_CUTOFF = 1', 'pad', 'a_cutoff'), 'PAD_A_CUTOFF_2');
});

test('Insert slider puts a constant above the part and .vp on it, in one edit list', () => {
	const code = 'setcpm(30)\n\n// @color red\n$pad: note("c3").s("vibefm1:obervave")\n  .orbit(3)\n';
	const result = vpSliderEdits(code, 0, must(params[1], 'params[1]'), 40)!;
	assert.equal(result.name, 'PAD_A_RESONANCE');
	assert.equal(
		apply(code, result.edits),
		'setcpm(30)\n\nconst PAD_A_RESONANCE = slider(40, 0, 127)\n// @color red\n$pad: note("c3").s("vibefm1:obervave")\n  .orbit(3).vp("a_resonance", PAD_A_RESONANCE)\n',
	);
	// A .vp of the same parameter already on the part gets the slider as its value.
	const twice = '$pad: s("vibefm1:obervave").vp("a_cutoff", 64)\n';
	assert.equal(apply(twice, vpSliderEdits(twice, 0, must(params[0], 'params[0]'), 64)!.edits), 'const PAD_A_CUTOFF = slider(64, 0, 127, 1)\n$pad: s("vibefm1:obervave").vp("a_cutoff", PAD_A_CUTOFF)\n');
	assert.equal(vpSliderEdits('$pad: s("x"', 0, must(params[0], 'params[0]'), 1), undefined);
});

test('the part of a firmware copy is the one that names it on its orbit', () => {
	const code = '$kick: s("bd*4")\n$bass: s("vibefm1:obervave").orbit(2)\n$pad: s("vibefm1:obervave").orbit(3)\n';
	const model = readChains(code);
	assert.ok(!('error' in model));
	if ('error' in model) return;
	assert.equal(deviceChain(code, model.chains, { id: 'obervave', orbit: 3 }), 2);
	assert.equal(deviceChain(code, model.chains, { id: 'obervave', orbit: 9 }), 1);
});
