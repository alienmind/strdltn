import assert from 'node:assert/strict';
import test from 'node:test';
import { readSignal, signalAt, signalBounds, signalName } from './signal.ts';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('the forms a hand writes', () => {
	assert.deepEqual(readSignal('sine.range(300, 3000)'), { shape: 'sine', period: 1, min: 300, max: 3000, exp: false, segments: 0, bipolar: false, offset: 0 });
	assert.deepEqual(readSignal('perlin'), { shape: 'perlin', period: 1, min: 0, max: 1, exp: false, segments: 0, bipolar: false, offset: 0 });
	const slow = readSignal('saw.slow(4).rangex(200, 4000)')!;
	assert.equal(slow.period, 4);
	assert.equal(slow.exp, true);
	assert.equal(readSignal('rand.segment(8).range(0, 12)')!.segments, 8);
	assert.equal(readSignal('sine.fast(2).range(.2, .8)')!.period, 0.5);
	// The LFO drawer's own form, with its comment.
	assert.equal(readSignal('sine.slow(4).range(0.2, 0.8)/*lfo VOL*/')!.max, 0.8);
	assert.equal(readSignal('cosine')!.offset, 0.25);
	assert.equal(readSignal('sine2')!.bipolar, true);
});

test('what is not a signal it knows', () => {
	assert.equal(readSignal('"<400 800>"'), undefined);
	assert.equal(readSignal('sine.range(LO, HI)'), undefined);
	assert.equal(readSignal('sine.add(2)'), undefined);
	assert.equal(readSignal('sinewave'), undefined);
	assert.equal(readSignal('saw.slow(0)'), undefined);
});

test('the value at a cycle, and its bounds', () => {
	const sine = readSignal('sine.range(300, 3000)')!;
	assert.ok(near(signalAt(sine, 0), 1650));
	assert.ok(near(signalAt(sine, 0.25), 3000));
	assert.deepEqual(signalBounds(sine), [300, 3000]);
	const saw = readSignal('saw.slow(4).range(0, 8)')!;
	assert.ok(near(signalAt(saw, 2), 4));
	const exp = readSignal('saw.rangex(100, 10000)')!;
	assert.ok(near(signalAt(exp, 0.5), 1000));
	const held = readSignal('saw.segment(4).range(0, 1)')!;
	assert.equal(signalAt(held, 0.3), 0.25);
	assert.deepEqual(signalBounds(readSignal('sine2.range(0, 10)')!), [-10, 10]);
	assert.deepEqual(signalBounds(readSignal('sine.range(5, 1)')!), [1, 5]);
});

test('the short name', () => {
	assert.equal(signalName(readSignal('sine.range(1, 2)')!), '~ sine');
	assert.equal(signalName(readSignal('saw.slow(4)')!), '~ saw/4');
	assert.equal(signalName(readSignal('tri.fast(2)')!), '~ tri*2');
});
