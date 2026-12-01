import assert from 'node:assert/strict';
import test from 'node:test';
import { melodyClaims } from './calls.ts';
import { readRack } from './read.ts';

test('the Notes card stands for the note or n of a melody, as its root or as a call', () => {
	const ids = (code: string) => melodyClaims(readRack(code, 0)?.cards ?? []);
	assert.deepEqual(ids('$bass: n("<0 3> 2 4 6").scale("C:minor").s("sawtooth").lpf(600)\n'), ['source']);
	assert.equal(ids('$lead: s("sawtooth").note("c3 e3")\n').length, 1);
	assert.deepEqual(ids('$pad: chord("<Am7 Dm7>").voicing().s("sawtooth")\n'), []);
});
