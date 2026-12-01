// Cases for the WAV of a take in wav.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinFrames, peakOf, scaleFrames, wavOf } from './wav.ts';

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
