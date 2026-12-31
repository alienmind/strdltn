import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PREVIEW_BPM, DEFAULT_PREVIEW_LEVEL, firstVariation, playedShareOf, previewBeat, previewCycleSeconds, previewLevel, previewPlan } from './preview.ts';

test('samples play their file, wrapped like superdough', () => {
	const bd = { name: 'bd', type: 'sample', count: 2, urls: ['https://example/bd0.wav', 'https://example/bd1.wav'] };
	assert.deepEqual(previewPlan(bd, 0), { kind: 'sample', url: 'https://example/bd0.wav' });
	assert.deepEqual(previewPlan(bd, 3), { kind: 'sample', url: 'https://example/bd1.wav' });
});

test('plain waves and noise use plain Web Audio; other synths and soundfonts use superdough in Browser', () => {
	assert.deepEqual(previewPlan({ name: 'sawtooth', type: 'synth', count: 1 }, 0), { kind: 'oscillator', wave: 'sawtooth' });
	assert.deepEqual(previewPlan({ name: 'sin', type: 'synth', count: 1 }, 0), { kind: 'oscillator', wave: 'sine' });
	assert.deepEqual(previewPlan({ name: 'sqr', type: 'synth', count: 1 }, 0), { kind: 'oscillator', wave: 'square' });
	assert.deepEqual(previewPlan({ name: 'tri', type: 'synth', count: 1 }, 0), { kind: 'oscillator', wave: 'triangle' });
	assert.deepEqual(previewPlan({ name: 'pink', type: 'synth', count: 1 }, 0), { kind: 'noise', color: 'pink' });
	assert.deepEqual(previewPlan({ name: 'supersaw', type: 'synth', count: 1 }, 0), { kind: 'superdough', name: 'supersaw', index: 0, pitched: true });
	assert.deepEqual(previewPlan({ name: 'gm_acoustic_bass', type: 'soundfont', count: 1 }, 0), { kind: 'superdough', name: 'gm_acoustic_bass', index: 0, pitched: true });
});

test('a wavetable is one cycle, so it loops', () => {
	const wt = { name: 'wt_digital', type: 'wavetable', count: 1, urls: ['https://example/wt.wav'] };
	assert.deepEqual(previewPlan(wt, 0), { kind: 'sample', url: 'https://example/wt.wav', loop: true });
});

test('previewCycleSeconds computes one loop clamped to [0.5, 4] s', () => {
	assert.equal(previewCycleSeconds(), 240 / DEFAULT_PREVIEW_BPM);
	assert.equal(previewCycleSeconds({ bpm: 120 }), 2);
	assert.equal(previewCycleSeconds({ cps: 0.5 }), 2);
	assert.equal(previewCycleSeconds({ bpm: 128 }), 240 / 128);
	assert.equal(previewCycleSeconds({ bpm: 30 }), 4);
	assert.equal(previewCycleSeconds({ bpm: 600 }), 0.5);
});

test('the level of a preview is kept between 0 and 1, and is the default when it is not a number', () => {
	assert.equal(previewLevel(0.35), 0.35);
	assert.equal(previewLevel(0), 0);
	assert.equal(previewLevel(4), 1);
	assert.equal(previewLevel(-1), 0);
	assert.equal(previewLevel(undefined), DEFAULT_PREVIEW_LEVEL);
	assert.equal(previewLevel('1'), DEFAULT_PREVIEW_LEVEL);
});

test('the playhead runs over the share of the slice the preview plays', () => {
	assert.equal(playedShareOf(10, 2), 0.2);
	assert.equal(playedShareOf(1, 2), 1);
	assert.equal(playedShareOf(0, 2), 1);
});

test('a preview while the song plays starts on the next beat at least 50 ms away', () => {
	const clock = { cps: 0.5, latency: 0.1, num_cycles_at_cps_change: 0, seconds_at_cps_change: 10 };
	// At 0.5 cycles a second a beat is 0.5 s. At audio time 10.6 the song is heard at cycle 0.25: beat 2 starts now.
	assert.deepEqual(previewBeat(clock, 10.6), { at: 11.1, beat: 3 });
	const close = previewBeat(clock, 11.07);
	assert.equal(close.beat, 4, 'beat 3 is 30 ms away: too close');
	assert.ok(Math.abs(close.at - 11.6) < 1e-9);
});

test('a sound with no variation picked plays its first file that is not silence', () => {
	assert.equal(firstVariation(['/v/00-silence.mp3', '/v/01-voices.mp3']), 1);
	assert.equal(firstVariation(['/silence/bd.wav', '/silence/sd.wav']), 0);
	assert.equal(firstVariation(['/v/silence.wav']), 0);
	assert.equal(firstVariation(undefined), 0);
});
