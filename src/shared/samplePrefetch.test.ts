import assert from 'node:assert/strict';
import test from 'node:test';
import { samplesWanted } from './samplePrefetch.ts';

test('one entry per sound and n, with the bank in front as superdough names it', () => {
	const wanted = samplesWanted([
		{ s: 'bd', bank: 'TR909' },
		{ s: 'bd', bank: 'TR909' },
		{ s: 'hh', bank: 'tr909', n: 1 },
		{ s: 'hh', bank: 'tr909', n: 2 },
		{ s: 'numbers', n: 8 },
		{ s: 'numbers', n: 8, gain: 0.5 },
	]);
	assert.deepEqual(
		wanted.map((want) => `${want.sound}:${String(want.value.n ?? 0)}`),
		['tr909_bd:0', 'tr909_hh:1', 'tr909_hh:2', 'numbers:8'],
	);
});

test('rests, synths without a name and values that are not notes are left out', () => {
	assert.deepEqual(samplesWanted([{ s: '~' }, { note: 60 }, 3, null, { s: '' }]), []);
});

test('a pitched bank wants one file per note', () => {
	assert.equal(samplesWanted([{ s: 'piano', note: 60 }, { s: 'piano', note: 72 }, { s: 'piano', note: 60 }]).length, 2);
});
