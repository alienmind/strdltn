import assert from 'node:assert/strict';
import { test } from 'node:test';
import { remoteStep } from './remoteEngine.ts';

test('a playing song that evaluated plays there, also a live update of the same song', () => {
	assert.deepEqual(remoteStep(undefined, { id: 'a', started: true, fresh: 's("bd")' }), { send: [{ type: 'play', code: 's("bd")' }], owner: 'a' });
	assert.deepEqual(remoteStep('a', { id: 'a', started: true, fresh: 's("hh")' }), { send: [{ type: 'play', code: 's("hh")' }], owner: 'a' });
	// A mute from a view: the page hears it at once too.
	assert.deepEqual(remoteStep('a', { id: 'a', started: true, fresh: 'x', at: 'now' }), { send: [{ type: 'play', code: 'x', at: 'now' }], owner: 'a' });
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
