import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { KNOB_SNIPPET } from './knob.ts';
import { rackMapEdits } from './rackMap.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const lead = '$lead: note("c3").s("sawtooth").lpf(800).delay(.4)\n';

test('a knob on a plain number is pinned and mapped in one edit, with the knob line once', () => {
	const out = apply(lead, rackMapEdits(lead, 0, 'lowpass', 'lpf', 74));
	assert.equal(out, `${KNOB_SNIPPET}$lead: note("c3").s("sawtooth").lpf(slider(800, 20, 20000, 1).knob(74)).delay(.4)\n`);
	const two = apply(out, rackMapEdits(out, 0, 'delay', 'delay', 75));
	assert.match(two, /\.delay\(slider\(0\.4, 0, 1\)\.knob\(75\)\)/);
	assert.equal(two.split("register('knob'").length, 2);
});

test('a missing knob is added as a call with a mapped slider', () => {
	assert.match(apply(lead, rackMapEdits(lead, 0, 'lowpass', 'lpq', 71)), /\.lpq\(slider\([^()]*\)\.knob\(71\)\)/);
});

test('a knob on a slider gets the CC, or a new one in place of the old', () => {
	const song = `${KNOB_SNIPPET}$a: s("saw").lpf(slider(800, 200, 4000))\n`;
	const mapped = apply(song, rackMapEdits(song, 0, 'lowpass', 'lpf', 74));
	assert.match(mapped, /lpf\(slider\(800, 200, 4000\)\.knob\(74\)\)/);
	assert.match(apply(mapped, rackMapEdits(mapped, 0, 'lowpass', 'lpf', 20)), /\.knob\(20\)\)/);
	assert.ok('refused' in rackMapEdits(song, 0, 'nope', 'x', 1));
});
