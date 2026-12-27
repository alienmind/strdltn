import assert from 'node:assert/strict';
import test from 'node:test';
import { must } from '../must.ts';
import { byteBeatBytes } from './byteBeat.ts';
import { moverAt, moverOf, moverShape, tremoloWave } from './movers.ts';
import { partialsWave, readList, withLevel, writeList } from './partials.ts';
import { readRack } from './read.ts';
import { coarseWave, djfCurve, noisyWave, notchCurve, pulseBounds, pulseWave, shapedHit, vibratoWave, sweptWidth } from './soundPictures.ts';
import { formantCurve, mouth, vowelsOf } from './vowels.ts';
import { WARP_MODES, warpCurve, warpedSine, warpMode } from './warp.ts';

const card = (code: string, id: string) => must(readRack(code, 0)?.cards.find((c) => c.id === id), id);
const near = (a: number | undefined, b: number, by = 0.02) => assert.ok(Math.abs((a ?? NaN) - b) < by, `${a} is not ${b}`);

test("superdough's LFO shapes: ramp rises, saw falls, the triangle peaks at its skew", () => {
	assert.deepEqual([moverAt('ramp', 0.25), moverAt('saw', 0.25), moverAt('tri', 0.25), moverAt('tri', 0.2, 0.2), moverAt('square', 0.6), moverAt('square', 0.6, 0.7)], [0.25, 0.75, 0.5, 1, 0, 1]);
	assert.deepEqual([moverShape('"sine"'), moverShape('4'), moverShape('5'), moverShape(undefined)], ['sine', 'square', 'tri', 'tri']);
});

test('the LFO of a cutoff is read when one of its calls is written', () => {
	const read = (code: string) => moverOf(card(code, 'lpf'), 'lp', 0.5, { depth: 1, offset: -0.5 });
	assert.equal(read('$a: s("saw").lpf(500).lpenv(2)\n'), undefined);
	assert.deepEqual(read('$a: s("saw").lpf(500).lpsync(4).lpshape("sine")\n'), { shape: 'sine', rate: 2, depth: 1, skew: 0.5, offset: -0.5 });
});

test('the tremolo goes down to 1 - depth', () => {
	const wave = tremoloWave(card('$a: s("saw").tremolo(2).tremolodepth(.5).tremoloshape("square")\n', 'tremolo'), 0.5, 1, 101);
	near(Math.min(...wave), 0.5);
	near(Math.max(...wave), 0.5 + 0.5 ** 1.5);
});

test('the warps start at 0, stay in the wave, and none is no change', () => {
	for (const mode of WARP_MODES) for (const amount of [0, 0.3, 1]) for (const p of warpCurve(mode, amount, 33)) assert.ok(p >= 0 && p <= 1, `${mode} ${amount}: ${p}`);
	near(warpCurve('none', 1, 3)[1], 0.5);
	near(warpCurve('bendp', 1, 3)[1], 0.0625);
	near(warpCurve('asym', 0.5, 101)[50], 0.5 * (0.5 / 0.505));
	assert.ok((warpedSine('flip', 0.5, 5)[1] ?? 0) < 0);
	assert.deepEqual([warpMode('"BENDP"'), warpMode('"what"')], ['bendp', 'none']);
});

test('the pictures of the small devices', () => {
	assert.equal(pulseWave(0.25, 101).filter((v) => v > 0).length, 27);
	assert.deepEqual(pulseBounds(0.5, 0.4), [0.3, 0.7]);
	near(Math.max(...vibratoWave(5, 2)), 2);
	assert.deepEqual(noisyWave(0).mixed, noisyWave(0).dry);
	assert.equal(new Set(coarseWave(8, 64).after).size, 8);
	assert.deepEqual([djfCurve(0.5).kind, djfCurve(0.2).kind, djfCurve(0.8).kind], ['off', 'low', 'high']);
	near(Math.min(...notchCurve(1000, 0.75, 0, 2001)), 0);
	const hard = shapedHit(1, 0);
	assert.ok(Math.max(...hard.after) > Math.max(...hard.before));
	near(shapedHit(0, 0).after[10], shapedHit(0, 0).before[10] ?? 0);
});

test('a list of harmonics: read, changed, written, summed', () => {
	assert.deepEqual(readList('[1, .5, 0]'), [1, 0.5, 0]);
	assert.deepEqual(readList('"1:0:1"'), [1, 0, 1]);
	assert.equal(readList('binaryL(irand(256))'), undefined);
	assert.equal(writeList(withLevel([1], 3, 0.256)), '[1, 0, 0, 0.26]');
	near(partialsWave([1], [], 'user', 5)[1], 1);
	near(partialsWave([1], [0.25], 'user', 5)[0], -1);
});

test('byte beats are read by a reader of formulas and nothing else', () => {
	const real = (t: number) => (t * ((t >> 12) | (t >> 8)) & 63 & (t >> 4)) & 255;
	assert.deepEqual(byteBeatBytes("'t*(t>>12|t>>8)&63&t>>4'", 40, 777), Array.from({ length: 40 }, (_, i) => real(i * 777)));
	assert.deepEqual(byteBeatBytes('"t%2?sin(t)*0+7:-1"', 2), [255, 7]);
	for (const bad of ["'alert(1)'", "'t.constructor'", "'t=>t'", "'constructor(t)'", 'song', "''"]) assert.equal(byteBeatBytes(bad, 4), undefined, bad);
});

test('a vowel opens and spreads the mouth', () => {
	assert.ok(mouth('a').open > mouth('i').open && mouth('i').wide > mouth('u').wide);
	assert.deepEqual(vowelsOf('"<a e i>"'), ['a', 'e', 'i']);
	assert.ok(Math.max(...formantCurve('a')) > 0.9);
});

test('the sweep of a pulse goes from its narrowest to its widest and back', () => {
	assert.deepEqual([0, 0.25, 0.5, 1].map((s) => Number(sweptWidth(0.5, 0.4, 1, s).toFixed(3))), [0.3, 0.5, 0.7, 0.3]);
});
