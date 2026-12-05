import assert from 'node:assert/strict';
import test from 'node:test';
import { argSpec, rangeFromDoc } from './ranges.ts';

const param = (description: string, name = 'x', type = 'number | Pattern') => ({ name, type, description });

test('the reference words give a range', () => {
	assert.deepEqual(rangeFromDoc(param('between 0 and 1')), { min: 0, max: 1 });
	assert.deepEqual(rangeFromDoc(param('between 1 (for drastic reduction in bit-depth) to 16 (for barely no reduction).')), { min: 1, max: 16 });
	assert.deepEqual(rangeFromDoc(param('sustain level (0 to 1)')), { min: 0, max: 1 });
	assert.deepEqual(rangeFromDoc(param('Position in the wavetable from 0 to 1')), { min: 0, max: 1 });
	assert.deepEqual(rangeFromDoc(param('MIDI program number (0-127)')), { min: 0, max: 127 });
	// A frequency turns on a log scale from 20 Hz, also when the words say 0.
	assert.deepEqual(rangeFromDoc(param('audible between 0 and 20000', 'frequency')), { min: 20, max: 20000, log: true, step: 1 });
	assert.deepEqual(rangeFromDoc(param('in Hz')), { min: 20, max: 20000, log: true, step: 1 });
	assert.deepEqual(rangeFromDoc(param('time in seconds.')), { min: 0, max: 2 });
	assert.deepEqual(rangeFromDoc(param('the number of steps to fill', 'steps')), { min: 0, max: 16, step: 1 });
	assert.equal(rangeFromDoc(param('speed of modulation')), undefined);
});

test('an argument spec: the table, the reference, the value written', () => {
	assert.equal(argSpec('lpf', 0, undefined, 800).label, 'Freq');
	assert.deepEqual(argSpec('glow', 0, param('between 0 and 4', 'amount'), 2), { min: 0, max: 4, label: 'amount', def: 2 });
	// The range grows to hold the value written.
	assert.deepEqual(argSpec('glow', 0, param('between 0 and 4', 'amount'), 9), { min: 0, max: 9, label: 'amount', def: 9 });
	assert.deepEqual(argSpec('spin', 0, param('speed'), 3), { min: 0, max: 6, label: 'x', def: 3 });
	assert.equal(argSpec('spin', 0, param('a name', 'name', 'string'), undefined).text, true);
	assert.equal(argSpec('spin', 1, undefined, undefined).text, true);
	assert.deepEqual(argSpec('spin', 1, undefined, -2), { min: -2, max: 4, label: 'arg 2', def: -2 });
});
