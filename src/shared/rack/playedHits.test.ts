import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sequenceEdits } from './drums.ts';
import type { PlayedHit } from './playedHits.ts';

const played = (string: string, hits: PlayedHit[], grid = 16, fresh?: number): string => {
	const code = `$d: s("${string}")`;
	const result = sequenceEdits(code, 0, undefined, { hits, grid, ...(fresh === undefined ? {} : { fresh }) });
	assert.ok('edits' in result, JSON.stringify(result));
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
};

test('a hit goes to the nearest step, whatever bar it was played in', () => {
	assert.equal(played('bd', [{ sound: 'bd', cycle: 5.26 }]), '$d: s("bd bd ~ ~")');
	assert.equal(played('bd', [{ sound: 'bd', cycle: 0.98 }]), '$d: s("bd")', 'just before the bar is its first step');
});

test('a hit that is there already changes nothing', () => {
	assert.equal(played('bd*4', [{ sound: 'bd', cycle: 2.25 }]), '$d: s("bd*4")');
});

test('the first hit of a sound gives it a row, as long as the clip', () => {
	assert.equal(played('bd', [{ sound: 'sd', cycle: 0.5 }, { sound: 'bd', cycle: 0.5 }]), '$d: s("bd*2, ~ sd")');
	const long = played('{bd ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~}%16', [{ sound: 'sd', cycle: 1.5 }]);
	assert.equal(/\{([~ ]*)sd/.exec(long)?.[1]?.split('~').length, 25, 'the hit is in the second bar of two');
});

test('a triplet goes in beside the quarters, and a finer row keeps what is between the steps', () => {
	assert.equal(played('bd*4', [{ sound: 'sd', cycle: 1 / 3 }], 12), '$d: s("bd ~ ~ bd sd ~ bd ~ ~ bd ~ ~")');
	const fine = '{bd bd ~ ~ ~ ~ ~ ~}%32';
	assert.equal(played(fine, [{ sound: 'bd', cycle: 2 / 16 }]), '$d: s("{bd bd ~ ~ bd ~ ~ ~}%32")');
});
