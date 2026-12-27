import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { readChains } from './chains.ts';
import { type Lfo, lfoEdits, lfoExpression, lfoRemoveEdits, lfoUpdateEdits, lfoValue, readLfos, shapeAt } from './lfo.ts';
import { must } from './must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const sine: Lfo = { shape: 'sine', period: 4, min: 0.2, max: 0.8 };

test('the expression says the rate as slow or fast', () => {
	assert.equal(lfoExpression(sine), 'sine.slow(4).range(0.2, 0.8)');
	assert.equal(lfoExpression({ shape: 'saw', period: 0.25, min: 200, max: 2000 }), 'saw.fast(4).range(200, 2000)');
	assert.equal(lfoExpression({ shape: 'square', period: 1, min: 0, max: 1 }), 'square.range(0, 1)');
	assert.equal(lfoExpression({ shape: 'tri', period: 1 / 3, min: 0.1, max: 0.9 }), 'tri.fast(3).range(0.1, 0.9)');
});

test('a slider in a const is replaced where the part uses it, and the const stays', () => {
	const song = 'const VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n$hats: s("hh*8").gain(VOL)\n';
	const out = apply(song, lfoEdits(song, 0, sine, 0));
	assert.equal(out, 'const VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)\n$hats: s("hh*8").gain(VOL)\n');
	// Every use without a part.
	const all = apply(song, lfoEdits(song, 0, sine));
	assert.equal(all.match(/\/\*lfo VOL\*\//g)?.length, 2);
	// The model still parses, the slider still exists.
	const model = readChains(out);
	assert.ok(!('error' in model) && model.sliders.length === 1);
});

test('an inline slider goes into the comment, its knob with it', () => {
	const song = '$bass: note("c2").s("sawtooth").lpf(slider(800, 200, 4000).knob(74)).gain(.5)\n';
	const out = apply(song, lfoEdits(song, 0, { shape: 'saw', period: 2, min: 200, max: 2000 }));
	assert.equal(out, '$bass: note("c2").s("sawtooth").lpf(saw.slow(2).range(200, 2000)/*lfo slider(800, 200, 4000).knob(74)*/).gain(.5)\n');
	const model = readChains(out);
	assert.ok(!('error' in model) && model.sliders.length === 0);
	// Remove LFO puts it back exactly.
	assert.equal(apply(out, lfoRemoveEdits(out, 0)), song);
});

test('the LFOs of a song are read back with their part and call', () => {
	const song = 'const VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)\n$lead: note("c").lpf(perlin.fast(2).range(300, 3000)/*lfo slider(900, 300, 3000)*/)\n$x: s("hh").gain("sine.range(0, 1)/*lfo nope*/")\n';
	const lfos = readLfos(song);
	assert.deepEqual(
		lfos.map(({ index, shape, period, min, max, source, chain, call }) => ({ index, shape, period, min, max, source, chain, call })),
		[
			{ index: 0, shape: 'sine', period: 4, min: 0.2, max: 0.8, source: 'VOL', chain: 0, call: 'gain' },
			{ index: 1, shape: 'perlin', period: 0.5, min: 300, max: 3000, source: 'slider(900, 300, 3000)', chain: 1, call: 'lpf' },
		],
	);
	assert.equal(song.slice(must(lfos[0], 'lfos[0]').from, must(lfos[0], 'lfos[0]').to), 'sine.slow(4).range(0.2, 0.8)/*lfo VOL*/');
});

test('an LFO is changed in place and removed again', () => {
	const song = 'const VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)\n';
	const changed = apply(song, lfoUpdateEdits(song, 0, { shape: 'square', period: 1, min: 0, max: 1 }));
	assert.equal(changed.split('\n')[1], '$drums: s("bd*4").gain(square.range(0, 1)/*lfo VOL*/)');
	assert.equal(apply(changed, lfoRemoveEdits(changed, 0)), 'const VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n');
	assert.ok('refused' in lfoRemoveEdits(song, 3));
});

test('refusals', () => {
	assert.ok('refused' in lfoEdits('$a: s(', 0, sine));
	assert.ok('refused' in lfoEdits('$a: s("bd")', 0, sine));
	// A const no part of the given one uses.
	assert.ok('refused' in lfoEdits('const V = slider(1, 0, 1)\n$a: s("bd").gain(V)\n$b: s("hh")\n', 0, sine, 1));
});

test('the shapes follow signal.mjs', () => {
	assert.equal(shapeAt('sine', 0), 0.5);
	assert.equal(Math.round(shapeAt('sine', 0.25) * 1000) / 1000, 1);
	assert.equal(shapeAt('saw', 0.25), 0.25);
	assert.equal(shapeAt('isaw', 0.25), 0.75);
	assert.equal(shapeAt('tri', 0.25), 0.5);
	assert.equal(shapeAt('tri', 0.5), 1);
	assert.equal(shapeAt('square', 0.25), 0);
	assert.equal(shapeAt('square', 0.75), 1);
	for (const shape of ['rand', 'perlin'] as const) {
		const v = shapeAt(shape, 1.37);
		assert.ok(v >= 0 && v <= 1);
		assert.equal(shapeAt(shape, 1.37), v);
	}
	// sine.slow(4).range(.2, .8) is at its top one cycle in.
	assert.equal(Math.round(lfoValue(sine, 1) * 1000) / 1000, 0.8);
});
