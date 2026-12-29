import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesReplacer } from './bytesJson.ts';
import { accessOf, readFromPlugins, readToPlugins } from './plugins.ts';

const overJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value, bytesReplacer));
const load = { slot: 1, id: 'a.b', url: 'x.wasm', state: 'AAA=' };

test('messages come through as they are, over postMessage and over JSON', () => {
	const chain = { type: 'plugins', chain: [load], open: [1] };
	assert.deepEqual(readToPlugins(overJson(chain)), chain);
	const page = { type: 'pluginPage', slot: 1, data: new Uint8Array([1, 2, 3]) };
	assert.deepEqual(readToPlugins(page), page);
	assert.deepEqual(readToPlugins(overJson(page)), page);
	const up = { type: 'pluginMessages', slot: 2, messages: [new Uint8Array([9]), new Uint8Array([8, 7])] };
	assert.deepEqual(readFromPlugins(overJson(up)), up);
	assert.deepEqual(readFromPlugins({ ...up, messages: [new Uint8Array([9]).buffer] })?.type, 'pluginMessages');
});

test('a wrong shape is nothing', () => {
	assert.equal(readToPlugins({ type: 'plugins', chain: [{ ...load, state: 'a b' }], open: [] }), undefined);
	assert.equal(readToPlugins({ type: 'plugins', chain: [load], open: ['1'] }), undefined);
	assert.equal(readFromPlugins({ type: 'pluginState', slot: 1, id: 'a b' }), undefined);
	assert.equal(readFromPlugins({ type: 'pluginState', slot: 1, id: 'a', state: '*/' }), undefined);
	assert.equal(readFromPlugins({ type: 'pluginMessages', slot: 1, messages: ['x'] }), undefined);
	assert.equal(readFromPlugins({ type: 'pluginStatus', slot: 1.5, id: 'a', ready: true }), undefined);
});

test('camera and screen are access, other features are not', () => {
	assert.deepEqual(accessOf(['audio-effect', 'webdaw:camera', 'webdaw:display-capture']), ['camera', 'display-capture']);
	assert.deepEqual(accessOf(['stereo', 'constructor']), []);
});
