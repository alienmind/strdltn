import assert from 'node:assert/strict';
import test from 'node:test';
import { chordBars, chordKeys, scaleKeys } from './harmony.ts';

test('a chord symbol lights its notes, the root marked', () => {
	assert.deepEqual(chordKeys('Am7'), { label: 'Am7', lit: [9, 0, 4, 7], root: 9 });
	assert.deepEqual(chordKeys('C^7'), { label: 'C^7', lit: [0, 4, 7, 11], root: 0 });
	assert.deepEqual(chordKeys('F#m7b5'), { label: 'F#m7b5', lit: [6, 9, 0, 4], root: 6 });
	assert.deepEqual(chordKeys('Bb'), { label: 'Bb', lit: [10, 2, 5], root: 10 });
	assert.deepEqual(chordKeys('G13#11'), { label: 'G13#11', lit: [] });
});

test('one chord per word of the string: one per bar of <...>', () => {
	assert.deepEqual(chordBars('"<Am7 Dm7 G7 C^7>"').map((k) => k.label), ['Am7', 'Dm7', 'G7', 'C^7']);
	assert.deepEqual(chordBars('chord("<C@2 ~ F!2>")').map((k) => k.label), ['C', 'F']);
	assert.deepEqual(chordBars('CHORDS'), [{ label: 'CHORDS', lit: [] }]);
});

test('a scale lights its notes; the first of several', () => {
	assert.deepEqual(scaleKeys('"C:minor"'), { label: 'C minor', lit: [0, 2, 3, 5, 7, 8, 10], root: 0 });
	assert.equal(scaleKeys('"<D:dorian A:minor>"')!.root, 2);
	// Words are split by spaces as in mini-notation: a scale of two words is written with a colon.
	assert.equal(scaleKeys('"c4:minor:pentatonic"')!.lit.length, 5);
	assert.equal(scaleKeys('"C:nonsense"'), undefined);
	assert.equal(scaleKeys('SCALE'), undefined);
});
