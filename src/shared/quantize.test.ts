import assert from 'node:assert/strict';
import test from 'node:test';
import { countdownLabel, DEFAULT_QUANTIZE, nextBoundary, QUANTIZE_VALUES, quantizeLabel, quantizeStep, readQuantize } from './quantize.ts';

test('every value has its step in bars, the triplets two thirds of the straight one', () => {
	const steps = Object.fromEntries(QUANTIZE_VALUES.map((value) => [value, quantizeStep(value)]));
	assert.deepEqual(steps, {
		none: 0,
		'8bars': 8,
		'4bars': 4,
		'2bars': 2,
		'1bar': 1,
		'1/2': 1 / 2,
		'1/2T': 1 / 3,
		'1/4': 1 / 4,
		'1/4T': 1 / 6,
		'1/8': 1 / 8,
		'1/8T': 1 / 12,
		'1/16': 1 / 16,
		'1/16T': 1 / 24,
		'1/32': 1 / 32,
	});
});

test('the menu names are Live\'s', () => {
	assert.deepEqual(QUANTIZE_VALUES.map(quantizeLabel), ['None', '8 Bars', '4 Bars', '2 Bars', '1 Bar', '1/2', '1/2T', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/16T', '1/32']);
});

test('1 bar lands on the next bar line the scheduler has not queried, as the launches always did', () => {
	assert.equal(nextBoundary(3.2, 3.4, '1bar'), 4);
	// The scheduler queried past the bar line already: the one after it.
	assert.equal(nextBoundary(3.95, 4.1, '1bar'), 5);
	// Exactly on a bar line: the next one, a launch never lands on the bar that is playing.
	assert.equal(nextBoundary(4, 4.2, '1bar'), 5);
	assert.equal(nextBoundary(0, 0, '1bar'), 1);
});

test('bars count from the start of the song, as Live counts from bar 1', () => {
	assert.equal(nextBoundary(3.2, 3.4, '2bars'), 4);
	assert.equal(nextBoundary(3.2, 3.4, '4bars'), 4);
	assert.equal(nextBoundary(3.2, 3.4, '8bars'), 8);
	assert.equal(nextBoundary(8.5, 8.6, '8bars'), 16);
});

test('notes and triplets land on their own grid, with no floating point dust', () => {
	assert.equal(nextBoundary(3.2, 3.3, '1/2'), 3.5);
	assert.equal(nextBoundary(3.2, 3.3, '1/4'), 3.5);
	assert.equal(nextBoundary(3.2, 3.3, '1/8'), 3.375);
	assert.equal(nextBoundary(3.2, 3.3, '1/16'), 3.3125);
	assert.equal(nextBoundary(3.2, 3.3, '1/32'), 3.3125);
	assert.equal(nextBoundary(3.2, 3.3, '1/2T'), 3 + 1 / 3);
	assert.equal(nextBoundary(3.2, 3.3, '1/4T'), 3 + 1 / 3);
	assert.equal(nextBoundary(3.2, 3.3, '1/8T'), 3 + 1 / 3);
	assert.equal(nextBoundary(3.2, 3.25, '1/16T'), 3 + 7 / 24);
	// Six triplet quarters make a bar: the sixth is the bar line itself.
	assert.equal(nextBoundary(3.9, 3.95, '1/4T'), 4);
	assert.equal(nextBoundary(5.99, 5.995, '1/16T'), 6);
});

test('None is immediate: the first cycle the scheduler has not queried', () => {
	assert.equal(nextBoundary(3.2, 3.4, 'none'), 3.4);
});

test('the committed end of render-ahead pushes a change to a later boundary', () => {
	assert.equal(nextBoundary(3.2, 4.25, '1bar'), 5);
	assert.equal(nextBoundary(3.2, 4.25, '1/4'), 4.5);
});

test('a value is read from text, forgiving case, spaces and bar or bars; 1 bar is the default', () => {
	assert.equal(DEFAULT_QUANTIZE, '1bar');
	assert.equal(readQuantize('2 Bars'), '2bars');
	assert.equal(readQuantize('1 bar'), '1bar');
	assert.equal(readQuantize('1/16t'), '1/16T');
	assert.equal(readQuantize('None'), 'none');
	assert.equal(readQuantize('3bars'), undefined);
	assert.equal(readQuantize(4), undefined);
});

test('the countdown reads bars and beats', () => {
	assert.equal(countdownLabel(1.75), '1.3');
	assert.equal(countdownLabel(0.2), '0.0');
	assert.equal(countdownLabel(-1), '0.0');
});
