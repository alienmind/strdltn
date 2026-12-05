// Cases for the assembly of an engine page's take in takeAssembly.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTakeInfo, readTakePart, TakeAssembly } from './takeAssembly.ts';
import { wavHeader } from './wav.ts';

const info = { kind: 'render' as const, frames: 3, rate: 48000, peak: 0.5, seconds: 1 };

test('the parts in order make the WAV, header first', () => {
	const takes = new TakeAssembly();
	assert.equal(takes.add(1, 0, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])), undefined);
	assert.equal(takes.add(1, 1, Uint8Array.from([9, 10, 11, 12])), undefined);
	const result = takes.finish(1, info);
	assert.equal(result.ok, true);
	if (!result.ok) return;
	assert.deepEqual([...result.wav.slice(0, 44)], [...wavHeader(3, 48000)]);
	assert.deepEqual([...result.wav.slice(44)], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
	assert.equal(result.seconds, 1);
	assert.equal(takes.open, 0);
});

test('a part out of order drops the take, and a take short of frames is an error', () => {
	const takes = new TakeAssembly();
	assert.match(takes.add(2, 1, new Uint8Array(4)) ?? '', /part 1 came where 0 was due/);
	assert.equal(takes.open, 0);
	takes.add(3, 0, new Uint8Array(8));
	const short = takes.finish(3, info);
	assert.equal(short.ok, false);
	assert.match(short.ok ? '' : short.error, /2 of its 3 frames/);
	const empty = takes.finish(4, { ...info, frames: 0 });
	assert.match(empty.ok ? '' : empty.error, /made no audio/);
});

test('the query of a part and of the last POST are read whole or not at all', () => {
	assert.deepEqual(readTakePart(new URLSearchParams('take=2&part=0')), { take: 2, part: 0 });
	assert.equal(readTakePart(new URLSearchParams('take=2')), undefined);
	assert.equal(readTakePart(new URLSearchParams('take=0&part=1')), undefined);
	assert.deepEqual(readTakeInfo(new URLSearchParams('take=2&done=1&kind=record&frames=10&rate=48000&peak=1.2&seconds=0.5')), { take: 2, kind: 'record', frames: 10, rate: 48000, peak: 1.2, seconds: 0.5 });
	assert.equal(readTakeInfo(new URLSearchParams('take=2&done=1&kind=other&frames=10&rate=48000&peak=1&seconds=1')), undefined);
	assert.equal(readTakeInfo(new URLSearchParams('take=2&kind=record&frames=10&rate=48000&peak=1&seconds=1')), undefined);
	assert.equal(readTakeInfo(new URLSearchParams('take=2&done=1&kind=record&frames=1.5&rate=48000&peak=1&seconds=1')), undefined);
});
