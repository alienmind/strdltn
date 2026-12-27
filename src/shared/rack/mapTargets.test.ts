import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { must } from '../must.ts';
import { rackMapEdits } from './edits.ts';
import { deviceTarget, mapTarget } from './mapTargets.ts';
import { readRack } from './read.ts';

const cards = (code: string) => must(readRack(code, 0), 'a rack').cards;
const card = (code: string, id: string) => must(cards(code).find((c) => c.id === id), id);
const targets = (code: string, id: string) => card(code, id).params.map((p) => mapTarget(card(code, id), p) ?? '-');
function mapped(code: string, id: string, control: string): string {
	const result: Edits = rackMapEdits(code, 0, id, control);
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return result.edits.reduce((out, e) => out.slice(0, e.from) + e.insert + out.slice(e.to), code);
}

test('a knob the code writes can be moved, one that is not there cannot', () => {
	assert.deepEqual(targets('$a: s("saw").lpf(500).lpq(4)\n', 'lpf'), ['lpf', 'lpq', '-']);
	assert.deepEqual(targets('$a: note("c2").s("saw").pan(.5)\n', 'pan'), ['pan']);
	assert.deepEqual(targets('$a: s("saw").distort(2).distortvol(.4)\n', 'distort'), ['distort', 'distortvol']);
});

test('an attack is not a target: superdough fixes it when the note starts', () => {
	assert.deepEqual(targets('$a: s("saw").attack(.1).gain(.5)\n', 'adsr').filter((t) => t !== '-'), ['gain']);
});

test('a press on a device takes its first knob, on a sound its pitch', () => {
	assert.equal(deviceTarget(card('$a: s("saw").lpf(500).lpq(4)\n', 'lpf')), 'lpf');
	assert.equal(deviceTarget(card('$a: note("c2").s("saw")\n', 'src0')), 's');
	assert.equal(deviceTarget(card('$a: s("saw").rev()\n', 'p0')), undefined);
});

test('a map writes the control: over the one there, or as a new key', () => {
	assert.equal(mapped('$a: s("saw").lpf(500).pan(.5).lfo({ c: "lpf", rate: 4 })\n', 'm0', 'pan'), '$a: s("saw").lpf(500).pan(.5).lfo({ c: "pan", rate: 4 })\n');
	assert.equal(mapped('$a: s("saw").lpf(500).bmod({ b: 1 })\n', 'm0', 'lpf'), '$a: s("saw").lpf(500).bmod({ b: 1, control: "lpf" })\n');
	assert.equal(mapped('$a: s("saw").lpf(500).env()\n', 'm0', 'lpf'), '$a: s("saw").lpf(500).env({ control: "lpf" })\n');
});

test('only a modulator is mapped, and only to a control that moves', () => {
	const song = '$a: s("saw").lpf(500).lfo()\n';
	assert.ok('refused' in rackMapEdits(song, 0, 'lpf', 'gain'));
	assert.ok('refused' in rackMapEdits(song, 0, 'm0', '");alert(1)//'));
	assert.ok('refused' in rackMapEdits(song, 0, 'm0', 'attack'));
});
