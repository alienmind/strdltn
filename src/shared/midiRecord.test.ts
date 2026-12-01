import assert from 'node:assert/strict';
import test from 'node:test';
import { drumRowFor, keyPitch, mergeNotes, midiToDegree, quantizeTakes, recordDrums, recordedVelocity, recordStart } from './midiRecord.ts';
import { readScale } from './pianoroll.ts';
import type { Drums } from './steps.ts';
import { must } from './must.ts';

test('the count-in starts at the next bar line and lasts one bar', () => {
	assert.deepEqual(recordStart(3), { countIn: 3, start: 4 });
	assert.deepEqual(recordStart(3.2), { countIn: 4, start: 5 });
	assert.deepEqual(recordStart(0), { countIn: 0, start: 1 });
});

test('the computer keyboard: one octave from C4, Z/X move it; drums from C1', () => {
	assert.equal(keyPitch('a', 0, 'melody'), 60);
	assert.equal(keyPitch('W', 0, 'melody'), 61);
	assert.equal(keyPitch('k', 0, 'melody'), 72);
	assert.equal(keyPitch('a', -1, 'melody'), 48);
	assert.equal(keyPitch('a', 0, 'drums'), 36);
	assert.equal(keyPitch('q', 0, 'melody'), undefined);
});

test('takes are snapped to the grid of the clip, wrapped, and held to their bar', () => {
	const clip = { from: 0, cycles: 2, snap: 4, start: 5, end: 7 };
	const notes = quantizeTakes(
		[
			// Half a step early on the first beat: pulled onto it.
			{ on: 4.9, off: 5.2, pitch: 60, velocity: 127 },
			// Cycle 5 is the second bar of a two-bar clip that starts at cycle 0.
			{ on: 5.27, off: 5.5, pitch: 62, velocity: 64 },
			// Held past the end: lasts until the end, then is cut at its bar line.
			{ on: 6.5, pitch: 64, velocity: 100 },
			// Before the recording: left out.
			{ on: 4.5, off: 4.6, pitch: 70, velocity: 100 },
		],
		clip,
	);
	assert.deepEqual(notes, [
		{ start: 1, length: 0.25, pitch: 60, velocity: 1, chance: 1 },
		{ start: 1.25, length: 0.25, pitch: 62, velocity: 0.5, chance: 1 },
		{ start: 0.5, length: 0.5, pitch: 64, velocity: 0.79, chance: 1 },
	].sort((a, b) => a.start - b.start));
	// The last step rounds up to the next downbeat, the first of the clip.
	assert.equal(must(quantizeTakes([{ on: 1.95, off: 2, pitch: 60, velocity: 100 }], { from: 0, cycles: 1, snap: 4, start: 1, end: 2 })[0], '95, off: 2, pitch: 60, velocity: 100 }], { from: 0, cycles: 1, snap: 4, start: 1, end: 2 })[0]').start, 0);
});

test('degrees of a scale for an n(...) part', () => {
	const scale = readScale('C:minor')!;
	assert.equal(midiToDegree(48, scale), 0);
	assert.equal(midiToDegree(51, scale), 2);
	assert.equal(midiToDegree(60, scale), 7);
	assert.equal(midiToDegree(46, scale), -1);
	// E natural is not in C minor: the degree below, Eb.
	assert.equal(midiToDegree(52, scale), 2);
});

test('replace and overdub', () => {
	const old = [
		{ start: 0, length: 0.25, pitch: 48, velocity: 1, chance: 1 },
		{ start: 0.5, length: 0.25, pitch: 52, velocity: 1, chance: 1 },
	];
	const recorded = [
		{ start: 0.5, length: 0.5, pitch: 52, velocity: 0.5, chance: 1 },
		{ start: 0.75, length: 0.25, pitch: 55, velocity: 1, chance: 1 },
	];
	assert.deepEqual(mergeNotes(old, recorded, false), recorded);
	assert.deepEqual(mergeNotes(old, [], false), old);
	assert.deepEqual(mergeNotes(old, recorded, true), [old[0], ...recorded]);
	assert.equal(recordedVelocity(recorded, false), true);
	assert.equal(recordedVelocity([must(recorded[1], 'recorded[1]')], false), false);
	assert.equal(recordedVelocity([must(recorded[1], 'recorded[1]')], true), true);
});

test('drum notes go to rows by their GM sound, else in order from C1', () => {
	const rows = ['bd', 'tr909_sd', 'hh:2'];
	assert.equal(drumRowFor(36, rows), 0);
	assert.equal(drumRowFor(38, rows), 1);
	assert.equal(drumRowFor(42, rows), 2);
	assert.equal(drumRowFor(37, rows), 1);
	assert.equal(drumRowFor(60, rows), undefined);
	const drums: Drums = { steps: 4, merged: false, rows: [{ sound: 'bd', hits: [1, 0, 0, 0], euclid: { k: 1, n: 4, r: 0 } }, { sound: 'sd', hits: [0, 0, 1, 0] }] };
	const takes = [
		{ on: 3.0, pitch: 36, velocity: 100 },
		{ on: 3.51, pitch: 36, velocity: 100 },
		{ on: 3.74, pitch: 99, velocity: 100 },
	];
	const window = { from: 0, start: 3, end: 4 };
	assert.deepEqual(recordDrums(drums, takes, window, false).rows, [
		{ sound: 'bd', hits: [1, 0, 1, 0] },
		{ sound: 'sd', hits: [0, 0, 0, 0] },
	]);
	assert.deepEqual(recordDrums(drums, takes, window, true).rows, [{ sound: 'bd', hits: [1, 0, 1, 0] }, drums.rows[1]]);
	assert.equal(recordDrums(drums, [], window, false), drums);
});
