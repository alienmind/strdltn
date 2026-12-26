import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { must } from '../must.ts';
import { rackAddEdits, rackBypassEdits, rackTextEdits, rackValueEdits } from './edits.ts';
import { readRack } from './read.ts';

const cardOf = (code: string, id = 'm0') => must(readRack(code, 0)?.cards.find((c) => c.id === id), id);
function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((out, e) => out.slice(0, e.from) + e.insert + out.slice(e.to), code);
}
const turned = (code: string, param: string, value: number, card = 'm0') => apply(code, rackValueEdits(code, 0, [{ card, param, value }]));

test('an lfo is a device that moves the control before it', () => {
	const card = cardOf('$a: s("saw").lpf(500).lfo({ r: 2, depth: slider(.5, 0, 1) })\n');
	assert.equal(card.title, 'LFO');
	assert.equal(card.target, 'lpf');
	assert.deepEqual(card.params.map((p) => [p.name, p.kind, p.value]), [['rate', 'literal', 2], ['depth', 'slider', 0.5], ['shape', 'missing', undefined], ['skew', 'missing', undefined]]);
});

test('the control it names comes first, and one modulator does not move another', () => {
	assert.equal(cardOf('$a: s("saw").lpf(500).env({ c: "lpf", sc: "q" })\n').target, 'lpf q');
	assert.equal(cardOf('$a: s("saw").lpf(500).lfo().env({ a: 1 })\n', 'm1').target, 'lpf');
});

test('a knob writes its key: in place, after the last one, in an empty object or none', () => {
	assert.equal(turned('$a: s("saw").lpf(500).lfo({ r: 2 })\n', 'rate', 4), '$a: s("saw").lpf(500).lfo({ r: 4 })\n');
	assert.equal(turned('$a: s("saw").lpf(500).lfo({ r: 2 })\n', 'skew', 0.25), '$a: s("saw").lpf(500).lfo({ r: 2, skew: 0.25 })\n');
	assert.equal(turned('$a: s("saw").lpf(500).lfo({})\n', 'rate', 4), '$a: s("saw").lpf(500).lfo({ rate: 4 })\n');
	assert.equal(turned('$a: s("saw").lpf(500).lfo()\n', 'rate', 4), '$a: s("saw").lpf(500).lfo({ rate: 4 })\n');
});

test('a choice of a menu is written as a string', () => {
	const song = '$a: s("saw").lpf(500).lfo({ r: 2 })\n';
	assert.equal(apply(song, rackTextEdits(song, 0, { card: 'm0', param: 'shape', value: 'square' })), '$a: s("saw").lpf(500).lfo({ r: 2, shape: "square" })\n');
	const vowel = "$a: s(\"saw\").vowel('a')\n";
	assert.equal(apply(vowel, rackTextEdits(vowel, 0, { card: 'vowel', param: 'vowel', value: 'o' })), '$a: s("saw").vowel("o")\n');
	const warp = '$a: s("wt_x").warp(.5)\n';
	assert.equal(apply(warp, rackTextEdits(warp, 0, { card: 'warp', param: 'warpmode', value: 'bendp' })), '$a: s("wt_x").warp(.5).warpmode("bendp")\n');
	assert.ok('refused' in rackTextEdits(warp, 0, { card: 'warp', param: 'warpmode', value: '");alert(1)//' }));
	const melody = '$a: note("c3").s("sawtooth").lpf(500)\n';
	assert.equal(apply(melody, rackTextEdits(melody, 0, { card: 'src0', param: 's', value: 'sine' })), '$a: note("c3").s("sine").lpf(500)\n');
	const root = '$a: s("sawtooth").lpf(500)\n';
	assert.equal(apply(root, rackTextEdits(root, 0, { card: 'source', param: 's', value: 'sine' })), '$a: s("sine").lpf(500)\n');
	const bars = '$a: s("user").partials([1, 0])\n';
	assert.equal(apply(bars, rackTextEdits(bars, 0, { card: 'partials', param: 'partials', value: '[1, 0.5]', raw: true })), '$a: s("user").partials([1, 0.5])\n');
});

test('bypassed, a modulator comes back as it was', () => {
	const song = '$a: s("saw").lpf(500).lfo({ r: 2 }).room(.2)\n';
	const off = apply(song, rackBypassEdits(song, 0, 'm0'));
	assert.equal(off, '$a: s("saw").lpf(500)/* .lfo({ r: 2 }) */.room(.2)\n');
	assert.equal(apply(off, rackBypassEdits(off, 0, 'm0~')), song);
});

test('the menu adds one', () => {
	const song = '$a: s("saw").lpf(500)\n';
	assert.equal(apply(song, rackAddEdits(song, 0, 'lfo')), '$a: s("saw").lpf(500).lfo({ rate: 2, depth: .5 })\n');
	assert.equal(apply(song, rackAddEdits(song, 0, 'chunk')), '$a: s("saw").lpf(500).chunk(4, fast(2))\n');
});
