import assert from 'node:assert/strict';
import test from 'node:test';
import { visualsGate } from './visualsGate.ts';

test('visualsGate: everything draws while the song plays with the code shown', () => {
	assert.deepEqual(visualsGate({ playing: true, codeShown: true }), { painters: true, hydra: true });
});

test('visualsGate: nothing draws under the Arrangement or the Session, playing or not', () => {
	assert.deepEqual(visualsGate({ playing: true, codeShown: false }), { painters: false, hydra: false });
	assert.deepEqual(visualsGate({ playing: false, codeShown: false }), { painters: false, hydra: false });
});

test('visualsGate: Hydra rests while the song is stopped', () => {
	assert.equal(visualsGate({ playing: false, codeShown: true }).hydra, false);
});
