import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engineUrl, remoteStep } from './remoteEngine.ts';

test('the engine address is a loopback http origin', () => {
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: 'http://127.0.0.1:8801/' }), 'http://127.0.0.1:8801');
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: ' http://localhost:9000 ' }), 'http://localhost:9000');
});

test('no variable, another host, https or no address at all: no engine page', () => {
	assert.equal(engineUrl({}), undefined);
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: '' }), undefined);
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: 'http://example.com:8801' }), undefined);
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: 'https://127.0.0.1:8801' }), undefined);
	assert.equal(engineUrl({ STRDLTN_ENGINE_URL: 'not a url' }), undefined);
});

test('a playing song that evaluated plays there, also a live update of the same song', () => {
	assert.deepEqual(remoteStep(undefined, { id: 'a', started: true, fresh: 's("bd")' }), { send: [{ type: 'play', code: 's("bd")' }], owner: 'a' });
	assert.deepEqual(remoteStep('a', { id: 'a', started: true, fresh: 's("hh")' }), { send: [{ type: 'play', code: 's("hh")' }], owner: 'a' });
});

test('another song that evaluated while playing takes the engine page over from cycle 0', () => {
	assert.deepEqual(remoteStep('a', { id: 'b', started: true, fresh: 'note("c")' }), { send: [{ type: 'stop' }, { type: 'play', code: 'note("c")' }], owner: 'b' });
});

test('a report without a new evaluation changes nothing', () => {
	assert.deepEqual(remoteStep('b', { id: 'a', started: true }), { send: [], owner: 'b' });
	assert.deepEqual(remoteStep('a', { id: 'a', started: true }), { send: [], owner: 'a' });
});

test('an evaluation that does not play (a render, a stopped song) sends nothing', () => {
	assert.deepEqual(remoteStep(undefined, { id: 'a', started: false, fresh: 's("bd")' }), { send: [], owner: undefined });
});

test('only the song that plays there stops it', () => {
	assert.deepEqual(remoteStep('a', { id: 'a', started: false }), { send: [{ type: 'stop' }], owner: undefined });
	assert.deepEqual(remoteStep('b', { id: 'a', started: false }), { send: [], owner: 'b' });
	assert.deepEqual(remoteStep(undefined, { id: 'a', started: false }), { send: [], owner: undefined });
});
