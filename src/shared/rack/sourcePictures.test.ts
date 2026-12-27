import assert from 'node:assert/strict';
import test from 'node:test';
import { must } from '../must.ts';
import { readRack } from './read.ts';
import { fmSettings, fmWave, panOf, pitchAt, pitchEnvelope, unisonVoices } from './sourcePictures.ts';

const card = (code: string, kind: string) => must(must(readRack(code, 0), 'rack').cards.find((c) => c.kind === kind), kind);

test('FM reads its index and ratio, superdough defaults 0 and 1; index 0 is the plain sine', () => {
	assert.deepEqual(fmSettings(card('$a: note("c").fmi(3).fmh(2)\n', 'fmi')), { index: 3, ratio: 2 });
	assert.deepEqual(fmSettings(card('$a: note("c").fm(4)\n', 'fmi')), { index: 4, ratio: 1 });
	const plain = fmWave({ index: 0, ratio: 1 }, 5);
	assert.deepEqual(plain.map((v) => Math.round(v * 1000) / 1000 + 0), [0, 1, 0, -1, 0]);
	assert.notDeepEqual(fmWave({ index: 3, ratio: 2 }, 5), plain);
});

test('unison: five voices by default, spread evenly over the detune and the stereo width', () => {
	const voices = unisonVoices(card('$a: note("c").s("supersaw").detune(.4)\n', 'detune'));
	assert.equal(voices.length, 5);
	assert.deepEqual(voices.map((v) => Math.round(v.pitch * 100) / 100), [-0.2, -0.1, 0, 0.1, 0.2]);
	assert.deepEqual(voices.map((v) => Math.round(v.pan * 100) / 100), [-0.6, -0.3, 0, 0.3, 0.6]);
	const one = unisonVoices(card('$a: note("c").s("supersaw").unison(1).spread(1)\n', 'detune'));
	assert.deepEqual(one, [{ pitch: 0, pan: 0 }]);
});

test('the pitch envelope in semitones: 12 up from the note at the top, the anchor at the sustain', () => {
	const envelope = pitchEnvelope(card('$a: note("c").penv(12).pdecay(.2)\n', 'penv'));
	assert.equal(envelope.semitones, 12);
	// Only a decay written: superdough's sustain is then the minimum, so the note's pitch is the bottom.
	assert.equal(Math.round(pitchAt(envelope, 0)) + 0, 0);
	assert.equal(Math.round(pitchAt(envelope, 1)), 12);
	const plain = pitchEnvelope(card('$a: note("c").penv(-7)\n', 'penv'));
	assert.deepEqual(plain.adsr, { attack: 0.2, decay: 0.001, sustain: 1, release: 0.001 });
	assert.equal(pitchAt(plain, 0), 7);
	assert.equal(pitchAt(plain, 1) + 0, 0);
});

test('pan from 0 to 1, the middle by default', () => {
	assert.equal(panOf(card('$a: s("bd").pan(.2)\n', 'pan')), 0.2);
	assert.equal(panOf(card('$a: s("bd").pan(sine)\n', 'pan')), 0.5);
});
