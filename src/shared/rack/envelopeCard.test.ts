import assert from 'node:assert/strict';
import test from 'node:test';
import { FILTER_ADSR, SAMPLE_ADSR, SYNTH_ADSR } from '../envelope.ts';
import { cardEnvelope, defaultEnvelope, envelopeChanges, soundOf } from './envelopeCard.ts';
import { readRack } from './read.ts';

const cards = (code: string) => readRack(code, 0)!.cards;
const amp = (code: string) => cards(code).find((c) => c.kind === 'adsr')!;

test('a synth plays the synth envelope by default, a sample plays flat', () => {
	assert.equal(defaultEnvelope('"sawtooth"'), SYNTH_ADSR);
	assert.equal(defaultEnvelope(undefined), SYNTH_ADSR);
	assert.equal(defaultEnvelope('"bd:3"'), SAMPLE_ADSR);
	assert.equal(defaultEnvelope('"white"'), SYNTH_ADSR);
	assert.equal(soundOf(cards('$a: note("c3").s("sawtooth").attack(.1)\n')), '"sawtooth"');
	assert.equal(soundOf(cards('$a: s("bd sd").attack(.1)\n')), '"bd sd"');
	assert.equal(soundOf(cards('$a: note("c3").attack(.1)\n')), undefined);
});

test('the card plays its knobs, the rest filled in as superdough does', () => {
	const env = cardEnvelope(amp('$a: note("c3").s("sawtooth").attack(.2).release(1)\n'), SYNTH_ADSR);
	assert.deepEqual(env.adsr, { attack: 0.2, decay: 0.001, sustain: 1, release: 1 });
	assert.deepEqual(env.most, { attack: 2, decay: 2, release: 4 });
	assert.deepEqual(env.free, { attack: true, decay: true, sustain: true, release: true });
	const modulated = cardEnvelope(amp('$a: note("c3").s("sawtooth").attack(sine.range(.1, .5))\n'), SYNTH_ADSR);
	assert.equal(modulated.free.attack, false);
	assert.deepEqual(cardEnvelope(amp('$a: note("c3").gain(.5)\n'), SYNTH_ADSR).adsr, SYNTH_ADSR);
});

test('a corner dragged writes the knobs it moves, and not a modulated one', () => {
	const card = amp('$a: note("c3").s("sawtooth").attack(.25).decay(2).sustain(.5).release(1)\n');
	const env = cardEnvelope(card, SYNTH_ADSR);
	assert.deepEqual(envelopeChanges(card, env, 2, 0.25, 0.3), [
		{ card: 'adsr', param: 'decay', value: 0.25 },
		{ card: 'adsr', param: 'sustain', value: 0.3 },
	]);
	assert.deepEqual(envelopeChanges(card, env, 4, 0.875, 0), [{ card: 'adsr', param: 'release', value: 0.3 }]);
	const locked = amp('$a: note("c3").s("sawtooth").sustain("<.2 .8>")\n');
	assert.deepEqual(envelopeChanges(locked, cardEnvelope(locked, SYNTH_ADSR), 3, 0.7, 0.9), []);
});

test('a filter band reads its own envelope by prefix', () => {
	const band = cards('$a: note("c3").s("sawtooth").lpf(400).lpenv(4).lpattack(.3)\n').find((c) => c.kind === 'lpf')!;
	const env = cardEnvelope(band, FILTER_ADSR, 'lp');
	assert.equal(env.adsr.attack, 0.3);
	assert.equal(env.adsr.sustain, 1);
});

test('an envelope written as one line gives the picture its stages, a call after it takes over', () => {
	const line = cardEnvelope(amp('$a: s("saw").adsr(".1:.2:.5:.3")\n'), defaultEnvelope('"saw"'));
	assert.deepEqual(line.adsr, { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.3 });
	assert.equal(cardEnvelope(amp('$a: s("saw").adsr(".1:.2:.5:.3").attack(.4)\n'), defaultEnvelope('"saw"')).adsr.attack, 0.4);
});
