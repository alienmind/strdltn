import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tapValue } from './padSound.ts';

const notes = [
	{ s: 'bd', n: 3, bank: 'RolandTR909', gain: 0.5, lpf: 800 },
	{ s: 'hh', bank: 'RolandTR909', gain: 0.2 },
];

test('a pad plays the note of its part', () => {
	assert.deepEqual(tapValue({ part: '$kick', sound: 'hh', bank: 'RolandTR909' }, notes), notes[1]);
	assert.notEqual(tapValue({ part: '$kick', sound: 'bd' }, notes), notes[0], 'a copy: superdough writes into it');
});

test('a sound the part does not play goes through the effects of the part', () => {
	assert.deepEqual(tapValue({ part: '$kick', sound: 'sd', bank: 'RolandTR909' }, notes), { s: 'sd', bank: 'RolandTR909', gain: 0.5, lpf: 800 });
});

test('a part that plays nothing now gives the sound alone', () => {
	assert.deepEqual(tapValue({ part: '$kick', sound: 'sd' }, []), { s: 'sd' });
	assert.deepEqual(tapValue({ part: '$kick', sound: 'sd', bank: 'RolandTR909' }, ['~', undefined]), { s: 'sd', bank: 'RolandTR909' });
});
