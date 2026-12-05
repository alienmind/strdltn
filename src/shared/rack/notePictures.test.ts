import assert from 'node:assert/strict';
import test from 'node:test';
import { arpSteps, chordSize, offEchoes, readOff } from './notePictures.ts';

test('arp steps are the indices of the first cycle, wrapped by the chord', () => {
	assert.deepEqual(arpSteps('"0 2 1"'), {
		steps: [
			{ begin: 0, end: 1 / 3, row: 0 },
			{ begin: 1 / 3, end: 2 / 3, row: 2 },
			{ begin: 2 / 3, end: 1, row: 1 },
		],
		rows: 3,
	});
	// A chord of three notes: index 4 is its second note again.
	assert.deepEqual(arpSteps('"0 4"', 3)?.steps.map((s) => s.row), [0, 1]);
	// Two notes at once in one step.
	assert.deepEqual(arpSteps('"0 [0,2]"')?.steps.map((s) => [s.begin, s.row]), [[0, 0], [0.5, 0], [0.5, 2]]);
	assert.deepEqual(arpSteps('"<0 1> 2"')?.steps.map((s) => s.row), [0, 2]);
});

test('an arp of anything but numbers in quotes draws nothing', () => {
	assert.equal(arpSteps('"up down"'), undefined);
	assert.equal(arpSteps('PATTERN'), undefined);
	assert.equal(arpSteps('"0 ["'), undefined);
});

test('the chord size is the most notes that start together in the first cycle', () => {
	assert.equal(chordSize([{ start: 0 }, { start: 0 }, { start: 0 }, { start: 0.5 }]), 3);
	assert.equal(chordSize([{ start: 0 }, { start: 0.5 }]), undefined);
	assert.equal(chordSize([{ start: 1 }, { start: 1 }]), undefined);
});

test('off reads its time and a plain transposition', () => {
	assert.deepEqual(readOff('off(1/8, x => x.add(12))'), { timeText: '1/8', fn: 'x => x.add(12)', time: 0.125, semitones: 12 });
	assert.deepEqual(readOff('off(.25, x=>x.add(note(-5)))'), { timeText: '.25', fn: 'x=>x.add(note(-5))', time: 0.25, semitones: -5 });
	// Something else done to the copy: no semitones, the function as written.
	assert.deepEqual(readOff('off(1/16, x => x.add(7).gain(.5))'), { timeText: '1/16', fn: 'x => x.add(7).gain(.5)', time: 0.0625 });
	assert.deepEqual(readOff('off("<1/8 1/4>", rev)'), { timeText: '"<1/8 1/4>"', fn: 'rev' });
	assert.equal(readOff('fast(2)'), undefined);
});

test('the echoes come later and moved, and wrap round the cycle', () => {
	const notes = [
		{ start: 0, length: 0.25, pitch: 48 },
		{ start: 0.75, length: 0.25, pitch: 52 },
		{ start: 1, length: 0.25, pitch: 55 },
	];
	assert.deepEqual(offEchoes(notes, 0.125, 12), [
		{ start: 0.125, length: 0.25, pitch: 60 },
		{ start: 0.875, length: 0.25, pitch: 64 },
	]);
	assert.deepEqual(offEchoes([{ start: 0.9, length: 0.1, pitch: 0 }], 0.25).map((n) => Math.round(n.start * 100) / 100), [0.15]);
});
