import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { distortCurve, distortSettings, distortType, distortTypeEdits } from './distortion.ts';
import { must } from '../must.ts';
import { readRack } from './read.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const card = (code: string) => readRack(code, 0)!.cards.find((c) => c.kind === 'distort')!;

test('a type is picked by name, or by a number that wraps, as superdough does', () => {
	assert.equal(distortType('"diode"'), 'diode');
	assert.equal(distortType(4), 'diode');
	assert.equal(distortType('13'), 'diode');
	assert.equal(distortType(-1), 'chebyshev');
	assert.equal(distortType('nope'), 'scurve');
	assert.equal(distortType(undefined), 'scurve');
});

test('the curve passes through 0, is odd for a symmetric type, and is held by the volume', () => {
	const curve = distortCurve('soft', 2, 1, 5);
	assert.equal(curve[2], 0);
	assert.ok(Math.abs(must(curve[0], 'curve[0]') + must(curve[4], 'curve[4]')) < 1e-12);
	assert.ok(must(curve[4], 'curve[4]') > 0.99);
	assert.ok(Math.abs(must(distortCurve('hard', 2, 0.5, 5)[4], 'curve[4]') - 0.5) < 1e-12);
	// No drive: an S-curve is the straight line.
	assert.deepEqual(distortCurve('scurve', 0, 1, 3), [-1, 0, 1]);
	// The asymmetric diode is not odd.
	const asym = distortCurve('asym', 3, 1, 5);
	assert.ok(Math.abs(must(asym[0], 'asym[0]') + must(asym[4], 'asym[4]')) > 0.01);
	for (const y of distortCurve('chebyshev', 5, 1, 33)) assert.ok(Number.isFinite(y) && Math.abs(y) <= 1);
});

test('the settings come from the knobs, the type call, or the "drive:volume:type" string', () => {
	assert.deepEqual(distortSettings(card('$a: s("bd").dist(3).distvol(.5).disttype("fold")\n')), { drive: 3, volume: 0.5, type: 'fold', typeAt: 'call' });
	assert.deepEqual(distortSettings(card('$a: s("bd").distort("3:0.5:diode")\n')), { drive: 3, volume: 0.5, type: 'diode', typeAt: 'string' });
	assert.deepEqual(distortSettings(card('$a: s("bd").dist(2)\n')), { drive: 2, volume: 1, type: 'scurve', typeAt: 'none' });
});

test('a type picked writes .disttype("...") in place or after the card, and refuses what it cannot write', () => {
	const plain = '$a: s("bd").dist(2).room(.2)\n';
	const id = card(plain).id;
	assert.equal(apply(plain, distortTypeEdits(plain, 0, id, 'diode')), '$a: s("bd").dist(2).disttype("diode").room(.2)\n');
	const typed = '$a: s("bd").dist(2).disttype(1)\n';
	assert.equal(apply(typed, distortTypeEdits(typed, 0, card(typed).id, 'fold')), '$a: s("bd").dist(2).disttype("fold")\n');
	assert.ok('refused' in distortTypeEdits(plain, 0, id, 'x").hush().s("'));
	const inString = '$a: s("bd").distort("3:.5:diode")\n';
	assert.ok('refused' in distortTypeEdits(inString, 0, card(inString).id, 'fold'));
});
