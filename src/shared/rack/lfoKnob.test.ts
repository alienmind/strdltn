import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import type { Lfo } from '../lfoShape.ts';
import { must } from '../must.ts';
import { rackLfoEdits } from './edits.ts';
import { lfoFor } from './lfoKnob.ts';
import { readRack } from './read.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const wave: Lfo = { shape: 'sine', period: 13, min: 88, max: 196 };
const paramOf = (code: string, card: string, name: string) => must(readRack(code, 0)?.cards.find((c) => c.id === card)?.params.find((p) => p.name === name), name);

test('a number becomes a wave and comes back', () => {
	const song = '$growl: note("c2").s("sawtooth").hpf(150).hpq(1)\n';
	const out = apply(song, rackLfoEdits(song, 0, { card: 'hpf', param: 'hpf', lfo: wave }));
	assert.equal(out, '$growl: note("c2").s("sawtooth").hpf(sine.slow(13).range(88, 196)/*lfo 150*/).hpq(1)\n');
	assert.equal(paramOf(out, 'hpf', 'hpf').lfo, true);
	assert.deepEqual(lfoFor(paramOf(out, 'hpf', 'hpf')), wave);
	assert.equal(apply(out, rackLfoEdits(out, 0, { card: 'hpf', param: 'hpf' })), song);
});

test('a wave of the drawer changes in place and keeps what it replaced', () => {
	const song = '$a: s("saw").lpf(sine.slow(4).range(400, 800)/*lfo slider(500, 200, 4000)*/).lpq(tri.range(1, 2)/*lfo 3*/)\n';
	const out = apply(song, rackLfoEdits(song, 0, { card: 'lpf', param: 'lpq', lfo: { shape: 'saw', period: 1, min: 0, max: 9 } }));
	assert.equal(out, song.replace('tri.range(1, 2)', 'saw.range(0, 9)'));
});

test('a slider is replaced where the part uses it, a missing knob is written', () => {
	const song = 'const CUT = slider(500, 200, 4000)\n$a: s("saw").lpf(CUT)\n';
	assert.match(apply(song, rackLfoEdits(song, 0, { card: 'lpf', param: 'lpf', lfo: wave })), /\.lpf\(sine\.slow\(13\)\.range\(88, 196\)\/\*lfo CUT\*\/\)/);
	assert.match(apply(song, rackLfoEdits(song, 0, { card: 'lpf', param: 'lpq', lfo: wave })), /\.lpq\(sine\.slow\(13\)\.range\(88, 196\)\/\*lfo [\d.]+\*\/\)/);
});

test('a pattern and a signal written by hand are left alone', () => {
	const song = '$a: s("saw").lpf("400 800").hpf(sine.range(80, 200))\n';
	assert.equal(lfoFor(paramOf(song, 'lpf', 'lpf')), undefined);
	assert.equal(lfoFor(paramOf(song, 'hpf', 'hpf')), undefined);
	assert.ok('refused' in rackLfoEdits(song, 0, { card: 'lpf', param: 'lpf', lfo: wave }));
	assert.ok('refused' in rackLfoEdits(song, 0, { card: 'hpf', param: 'hpf' }));
	assert.ok('refused' in rackLfoEdits(song, 0, { card: 'nope', param: 'hpf', lfo: wave }));
});

test('the drawer opens around the number the knob has, inside its range', () => {
	assert.deepEqual(lfoFor({ kind: 'literal', value: 1000, def: 800, min: 20, max: 20000, log: true }), { shape: 'sine', period: 4, min: 500, max: 2000 });
	assert.deepEqual(lfoFor({ kind: 'missing', def: 0, min: 0, max: 1 }), { shape: 'sine', period: 4, min: 0, max: 0.25 });
	assert.equal(lfoFor({ kind: 'text', def: 0, min: 0, max: 1 }), undefined);
});
