import assert from 'node:assert/strict';
import { test } from 'node:test';
import { delaySound, soundDelay } from './soundDelay.ts';

const RATE = 48000;

/** Noise that is the same in every run. */
function noise(frames: number, level: number): Float32Array {
	let seed = 1;
	return Float32Array.from({ length: frames }, () => {
		seed = (seed * 48271) % 2147483647;
		return ((seed / 2147483647) * 2 - 1) * level;
	});
}

/** What an input hears: `sound` at `level` after `frames` frames, in noise. */
function heardAfter(sound: Float32Array, frames: number, level: number, noiseLevel: number): Float32Array {
	const heard = noise(RATE / 4, noiseLevel);
	sound.forEach((value, i) => (heard[frames + i] = (heard[frames + i] ?? 0) + value * level));
	return heard;
}

test('the delay is found to the frame, in a quiet room and in a noisy one', () => {
	const sound = delaySound(RATE);
	for (const [frames, level, noiseLevel] of [[0, 1, 0], [4321, 0.05, 0], [5000, 0.2, 0.1], [4800, -0.3, 0.05]] as const)
		assert.equal(soundDelay(sound, heardAfter(sound, frames, level, noiseLevel), RATE), frames / RATE);
});

test('an input that did not hear the sound has no delay', () => {
	const sound = delaySound(RATE);
	assert.equal(soundDelay(sound, noise(RATE / 4, 0.3), RATE), undefined);
	assert.equal(soundDelay(sound, new Float32Array(RATE / 4), RATE), undefined);
	assert.equal(soundDelay(sound, new Float32Array(10), RATE), undefined);
});
