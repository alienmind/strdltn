import assert from 'node:assert/strict';
import test from 'node:test';
import { visualsGate } from './visualsGate.ts';

test('visualsGate: everything draws while the song plays with the code shown', () => {
	assert.deepEqual(visualsGate({ playing: true, codeShown: true, wanted: true }), { painters: true, hydra: true });
});

test('visualsGate: nothing draws under the Arrangement or the Session, playing or not', () => {
	assert.deepEqual(visualsGate({ playing: true, codeShown: false, wanted: true }), { painters: false, hydra: false });
	assert.deepEqual(visualsGate({ playing: false, codeShown: false, wanted: true }), { painters: false, hydra: false });
});

test('visualsGate: Hydra rests while the song is stopped', () => {
	assert.equal(visualsGate({ playing: false, codeShown: true, wanted: true }).hydra, false);
});

test('visualsGate: with Visuals in editor off nothing draws, also with the code in sight and the song playing', () => {
	assert.deepEqual(visualsGate({ playing: true, codeShown: true, wanted: false }), { painters: false, hydra: false });
});
