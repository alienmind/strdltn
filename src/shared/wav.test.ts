// Cases for the WAV of a take in wav.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinFrames, pcmParts, peakOf, scaleFrames, wavHeader, wavOf } from './wav.ts';

const f32 = (...values: number[]) => Float32Array.from(values);

test('joinFrames joins the blocks and keeps the frames asked for', () => {
	const blocks = [f32(1, 2), f32(3), f32(4, 5)];
	assert.deepEqual([...joinFrames(blocks)], [1, 2, 3, 4, 5]);
	assert.deepEqual([...joinFrames(blocks, 1, 3)], [2, 3, 4]);
	assert.deepEqual([...joinFrames(blocks, 9)], []);
});

test('peakOf is the loudest sample of every channel, negative ones too', () => {
	assert.equal(peakOf([f32(0.25, -0.5), f32(0.4)]), 0.5);
	assert.equal(peakOf([]), 0);
});

test('scaleFrames scales in place', () => {
	const c = f32(0.5, -1);
	scaleFrames([c], 0.5);
	assert.deepEqual([...c], [0.25, -0.5]);
});

test('wavOf writes a 16-bit stereo header and clips above full scale', () => {
	const bytes = wavOf(f32(0, 2), f32(-2, 0.5), 48000);
	const view = new DataView(bytes.buffer);
	assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF');
	assert.equal(view.getUint32(24, true), 48000);
	assert.equal(view.getUint32(40, true), 8);
	assert.deepEqual([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true), view.getInt16(50, true)], [0, -32767, 32767, 16384]);
});

test('pcmParts reads the frames asked for across blocks, in parts, as the WAV holds them', () => {
	const left = [f32(0.1, 0.2), f32(0.3), f32(0.4, -0.9)];
	const right = [f32(-0.1, -0.2), f32(-0.3), f32(-0.4, 0.5)];
	const parts = [...pcmParts(left, right, 1, 3, 2)];
	assert.deepEqual(parts.map((p) => p.bytes.length), [8, 4]);
	assert.deepEqual(parts.map((p) => Math.round(p.peak * 10) / 10), [0.3, 0.4]);
	const joined = new Uint8Array([...parts[0]!.bytes, ...parts[1]!.bytes]);
	const whole = wavOf(f32(0.2, 0.3, 0.4), f32(-0.2, -0.3, -0.4), 48000);
	assert.deepEqual([...joined], [...whole.slice(44)]);
	assert.deepEqual([...wavHeader(3, 48000)], [...whole.slice(0, 44)]);
});

test('pcmParts to the end, and nothing for an empty range', () => {
	const parts = [...pcmParts([f32(1, 1, 1)], [f32(0, 0, 0)], 0, Infinity, 2)];
	assert.deepEqual(parts.map((p) => p.bytes.length), [8, 4]);
	assert.equal([...pcmParts([f32(1)], [f32(1)], 5, 3, 2)].length, 0);
	assert.equal([...pcmParts([f32(1)], [f32(1)], 0, 0, 2)].length, 0);
});
