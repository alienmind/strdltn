import assert from 'node:assert/strict';
import test from 'node:test';
import { compressedDb, compressorCurve, compressorSettings, duckCurve, duckSettings, hitSteps } from './dynamics.ts';
import { must } from '../must.ts';
import { readRack } from './read.ts';

const card = (code: string, kind: string) => readRack(code, 0)!.cards.find((c) => c.kind === kind)!;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('the compressor plays its knobs, its string, or superdough defaults', () => {
	assert.deepEqual(compressorSettings(card('$a: s("bd").compressor(-30).compressorRatio(6)\n', 'compressor')), { threshold: -30, ratio: 6, knee: 10 });
	assert.deepEqual(compressorSettings(card('$a: s("bd").compressor("-20:4:8:.01:.1")\n', 'compressor')), { threshold: -20, ratio: 4, knee: 8 });
	assert.deepEqual(compressorSettings(card('$a: s("bd").compressorRatio(2)\n', 'compressor')), { threshold: -3, ratio: 2, knee: 10 });
});

test('the transfer curve: straight below the knee, the ratio above it, smooth in between', () => {
	const hard = { threshold: -20, ratio: 4, knee: 0 };
	assert.equal(compressedDb(-40, hard), -40);
	assert.equal(compressedDb(0, hard), -15);
	const soft = { threshold: -20, ratio: 4, knee: 10 };
	assert.equal(compressedDb(-26, soft), -26);
	assert.ok(near(compressedDb(-14, soft), -18.5));
	// Continuous at both ends of the knee.
	assert.ok(near(compressedDb(-25, soft), -25));
	assert.ok(near(compressedDb(-15, soft), -20 + 5 / 4));
	const curve = compressorCurve(soft, 7);
	assert.equal(curve.length, 7);
	assert.equal(curve[0], -60);
	assert.ok(curve.every((v, i) => i === 0 || v >= must(curve[i - 1], 'the point before')));
});

test('the duck pumps down at each hit and comes back over its attack', () => {
	const settings = duckSettings(card('$a: s("bd*4").duck(2).duckdepth(.81).duckattack(.2)\n', 'duck'));
	assert.deepEqual(settings, { depth: 0.81, onset: 0, attack: 0.2 });
	const curve = duckCurve(settings, [0, 0.25, 0.5, 0.75], 2, 9);
	// A hit at each quarter of a 2 s cycle: at the hit the floor, 1 - sqrt(.81) = .1; half a second later back up.
	assert.ok(near(must(curve[0], 'curve[0]'), 0.1));
	assert.ok(near(must(curve[2], 'curve[2]'), 0.1));
	assert.equal(curve[1], 1);
	assert.deepEqual(duckCurve(settings, [], 2, 3), [1, 1, 1]);
	// Depth 0 does not duck (held at 1 by the floor's top).
	assert.ok(duckCurve({ depth: 0, onset: 0, attack: 0.1 }, [0], 2, 5).every((v) => v === 1));
	// An onset ramps down first.
	const slow = duckCurve({ depth: 1, onset: 0.5, attack: 0.5 }, [0], 2, 5);
	assert.ok(near(must(slow[0], 'slow[0]'), 1) && near(must(slow[1], 'slow[1]'), 0.01));
});

test('the duck is drawn over the steps the part hits', () => {
	assert.deepEqual(hitSteps(undefined), { cells: [1, 1, 1, 1], hits: [0, 0.25, 0.5, 0.75] });
	const sequence = { steps: 4, rows: [{ hits: [1, 0, 0, 0] }, { hits: [0, 0, 0.5, 0] }] };
	assert.deepEqual(hitSteps(sequence), { cells: [1, 0, 0.5, 0], hits: [0, 0.5] });
});
