import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyValue, tapValue } from './padSound.ts';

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

test('a key plays a note of its part at another pitch', () => {
	const melody = [{ note: 'c3', freq: 130, s: 'sawtooth', lpf: 800 }];
	assert.deepEqual(keyValue({ sound: 'square', note: 64 }, melody), { s: 'square', lpf: 800, note: 64 }, 'the sound in the code is the newer one');
	assert.deepEqual(keyValue({ sound: '', note: 64 }, melody), { s: 'sawtooth', lpf: 800, note: 64 });
	assert.deepEqual(keyValue({ sound: '', note: 64 }, []), { s: 'triangle', note: 64 });
});
