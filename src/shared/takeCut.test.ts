import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barsOfTake, cutTake, type InputSound, reportedDelay, takeEnd, type TakeSpan } from './takeCut.ts';

const RATE = 48000;

/** An input that is silent but for one loud frame at each of `times`, seconds on the clock of the context. */
function clicks(start: number, seconds: number, times: number[]): InputSound {
	const left = new Float32Array(Math.round(seconds * RATE));
	for (const time of times) left[Math.round((time - start) * RATE)] = 1;
	return { rate: RATE, start, left, right: left.slice() };
}

const loud = (channel: Float32Array) => [...channel.entries()].filter(([, value]) => value > 0.5).map(([at]) => at);

test('a take is as long as its bars, and what was played on a beat is on that beat', () => {
	const span: TakeSpan = { start: 10, bars: 2, cps: 0.5, delay: 0.085 };
	// Played on beats 2 and 5, a beat is half a second; the input has them late by the delay.
	const { left, right } = cutTake(clicks(9.7, 6, [10.5 + 0.085, 12 + 0.085]), span);
	assert.equal(left.length, 4 * RATE);
	assert.equal(right.length, left.length);
	assert.deepEqual(loud(left), [0.5 * RATE, 2 * RATE]);
	assert.deepEqual(loud(right), loud(left));
});

test('bars at a tempo that is no round number of frames keep the loop in time', () => {
	const cps = 133 / 240;
	const { left } = cutTake(clicks(0, 30, []), { start: 1, bars: 8, cps, delay: 0 });
	assert.ok(Math.abs(left.length / RATE - 8 / cps) <= 0.5 / RATE);
});

test('bars with no sound recorded are silent, and the take keeps its length', () => {
	const span: TakeSpan = { start: 10, bars: 1, cps: 0.5, delay: 0 };
	const late = cutTake(clicks(11, 0.5, [11.25]), span);
	assert.equal(late.left.length, 2 * RATE);
	assert.deepEqual(loud(late.left), [1.25 * RATE]);
	assert.deepEqual(loud(cutTake(clicks(20, 1, [20.5]), span).left), []);
});

test('both ends are faded, so the loop does not click', () => {
	const sound: InputSound = { rate: RATE, start: 0, left: new Float32Array(3 * RATE).fill(1), right: new Float32Array(3 * RATE).fill(1) };
	const { left } = cutTake(sound, { start: 0, bars: 1, cps: 0.5, delay: 0 });
	assert.equal(left[0], 0);
	assert.equal(left.at(-1), 0);
	assert.equal(left[RATE], 1);
	assert.equal(left[200], 1);
	assert.equal(sound.left[0], 1, 'the sound of the input is left as it was');
});

test('a recording goes on until the last bar is back from the input', () => {
	assert.equal(takeEnd({ start: 10, bars: 4, cps: 0.5, delay: 0.1 }), 18.1);
});

test('the parts of the delay a browser does not know count as none', () => {
	assert.equal(reportedDelay(0.01, 0.03, undefined, Number.NaN, -1), 0.04);
	assert.equal(reportedDelay(), 0);
});

test('a take ended by hand goes on to the next bar line, unless the hand was just late', () => {
	assert.deepEqual([0, 0.4, 1, 1.1, 1.2, 3.9, 4.125].map(barsOfTake), [1, 1, 1, 1, 2, 4, 4]);
});
