import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TakeBlocks } from './inputTake.ts';
import { cutTake, MAX_TAKE_SECONDS } from './takeCut.ts';

const RATE = 1000;
const block = (frame: number, ...values: number[]) => ({ frame, left: Float32Array.from(values), right: Float32Array.from(values) });

test('a take waits for the sound up to its end and says when it started', async () => {
	const peaks: number[] = [];
	const take = new TakeBlocks(RATE, (peak) => peaks.push(peak));
	take.add(block(5000, 0.5, 0.25));
	let ended = false;
	const end = take.until(5.004).then((sound) => {
		ended = true;
		return sound;
	});
	await Promise.resolve();
	assert.equal(ended, false);
	take.add(block(5002, -1, 0));
	const sound = await end;
	take.add(block(5004, 0.5, 0.5));
	assert.deepEqual([...sound.left], [0.5, 0.25, -1, 0]);
	assert.deepEqual([sound.start, sound.rate], [5, RATE]);
	assert.deepEqual(peaks, [0.5, 1, 0.5]);
});

test('a take whose sound is in already ends at once', async () => {
	const take = new TakeBlocks(RATE);
	take.add(block(0, 1, 2, 3));
	assert.equal((await take.until(0.002)).left.length, 3);
});

test('an input that goes away ends the take with what it has, also with nothing', async () => {
	const take = new TakeBlocks(RATE);
	take.add(block(100, 1));
	const end = take.until(9);
	take.finish();
	assert.deepEqual([...(await end).left], [1]);
	const empty = new TakeBlocks(RATE);
	empty.finish();
	const nothing = await empty.until(9);
	assert.equal(nothing.left.length, 0);
	assert.equal(cutTake(nothing, { start: 0, bars: 1, cps: 0.5, delay: 0 }).left.length, 2 * RATE);
});

test('a take that is forgotten ends by itself', async () => {
	const take = new TakeBlocks(RATE);
	const second = { left: new Float32Array(RATE), right: new Float32Array(RATE) };
	const end = take.until(1e6);
	for (let i = 0; i < MAX_TAKE_SECONDS + 5; i++) take.add({ frame: i * RATE, ...second });
	assert.equal((await end).left.length, MAX_TAKE_SECONDS * RATE);
});
