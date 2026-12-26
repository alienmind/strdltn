import assert from 'node:assert/strict';
import test from 'node:test';
import { harmonicsOf, supersawVoices, SYNTHS, synthsOf, wavePoints } from './soundWave.ts';

test('every synth of the card has a wave within -1 to 1 and its harmonics', () => {
	for (const name of SYNTHS) {
		const wave = wavePoints(name, 65);
		assert.equal(wave.length, 65, name);
		assert.ok(wave.every((v) => Math.abs(v) <= 1.0001), name);
		const levels = harmonicsOf(name, 8);
		assert.equal(levels.length, 8, name);
		assert.equal(levels[0], 1, name);
	}
	assert.deepEqual(wavePoints('triangle', 9).map((v) => Math.round(v)), [0, 1, 0, -1, 0, 1, 0, -1, 0]);
	assert.deepEqual(wavePoints('pink'), wavePoints('pink'));
	assert.equal(supersawVoices(17).length, 5);
});

test('harmonicsOf: a square has the odd harmonics, a sine only the first', () => {
	assert.deepEqual(harmonicsOf('square', 4), [1, 0, 1 / 3, 0]);
	assert.deepEqual(harmonicsOf('sine', 3), [1, 0, 0]);
});

test('synthsOf reads one synth, a short name and a pattern of synths', () => {
	assert.deepEqual(synthsOf('"saw"'), [{ name: 'saw', wave: 'sawtooth' }]);
	assert.deepEqual(synthsOf('"z_square"'), [{ name: 'z_square', wave: 'square' }]);
	assert.deepEqual(synthsOf('"<sawtooth square>*2 sawtooth"').map((s) => s.wave), ['sawtooth', 'square']);
});

test('synthsOf has none for a sample, a mix with a sample, code or no sound', () => {
	for (const text of ['"piano"', '"sine piano"', '"constructor"', 'pick(x)', '""', undefined]) assert.deepEqual(synthsOf(text), [], String(text));
});
