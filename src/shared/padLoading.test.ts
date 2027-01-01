import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type PadLoad, trackPadLoad } from './padLoading.ts';

const WHAT = { id: '1', what: 'RolandTR909', sounds: ['bd', 'sd'] };
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('a load that is quick says nothing', async () => {
	const said: PadLoad[] = [];
	assert.deepEqual(await trackPadLoad(WHAT, [Promise.resolve(1), Promise.resolve(2)], (load) => said.push(load)), [1, 2]);
	assert.deepEqual(said, []);
});

test('a slow one counts up to its end', async () => {
	const said: PadLoad[] = [];
	await trackPadLoad(WHAT, [wait(20), wait(40)], (load) => said.push(load), 1);
	assert.deepEqual(said.map(({ done, total }) => `${done}/${total}`), ['0/2', '1/2', '2/2']);
});

test('a sound that fails is named once at the end, however quick', async () => {
	const said: PadLoad[] = [];
	assert.deepEqual(await trackPadLoad(WHAT, [Promise.resolve(1), Promise.reject(new Error('offline'))], (load) => said.push(load)), [1, undefined]);
	assert.deepEqual(said, [{ id: '1', what: 'RolandTR909', done: 2, total: 2, failed: ['sd'] }]);
});
