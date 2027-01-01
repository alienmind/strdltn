import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padSounds, readDrumPart, sequenceEdits, type SequenceChange } from './drums.ts';
import { cellsOf } from './gridRows.ts';
import { readRack } from './read.ts';

const after = (string: string, change: SequenceChange): string => {
	const code = `$d: s("${string}")`;
	const result = sequenceEdits(code, 0, undefined, change);
	assert.ok('edits' in result, JSON.stringify(result));
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
};

test('a row on a coarser and on a finer grid', () => {
	const row = { hits: [1, 0, 0, 1, 0, 0, 0, 0] };
	assert.deepEqual(cellsOf(row, 8, 4), { hits: [1, 1, 0, 0], rate: 4 });
	assert.deepEqual(cellsOf(row, 8, 16).hits.flatMap((hit, i) => (hit ? [i] : [])), [0, 6]);
	assert.deepEqual(cellsOf({ hits: [1, 0, 0, 0, 0], rate: 16 }, 16, 12), { hits: [1, 0, 0, 0, 0], rate: 16 }, 'five sixteenths are no whole number of triplets');
});

test('a step of a triplet grid goes in beside the sixteenths', () => {
	const code = after('bd*4', { row: 0, step: 1, grid: 12 });
	assert.match(code, /bd/);
	const again = after(/"(.*)"/.exec(code)?.[1] ?? '', { row: 0, step: 1, grid: 12 });
	assert.equal(again, '$d: s("bd*4")', 'and out again');
});

test('a step gets a chance, and the row a length on the grid it is shown on', () => {
	assert.equal(after('bd*4', { row: 0, step: 4, grid: 16, chance: 0.75 }), '$d: s("bd bd?0.25 bd bd")');
	assert.equal(after('bd*4', { row: 0, length: 24, grid: 16 }).includes('}%16'), true);
});

test('double repeats the steps of every row, and a copy gives them to another sound', () => {
	const double = after('bd ~ ~ ~, ~ sd', { row: 0, double: true });
	assert.equal((double.match(/bd/g) ?? []).length, 2);
	assert.equal((double.match(/sd/g) ?? []).length, 2);
	assert.equal(after('bd*4, hh*8', { row: 0, copyTo: 'sd' }), '$d: s("bd*4, hh*8, sd*4")');
	assert.equal(after('bd*4, hh*8', { row: 0, copyTo: 'hh' }), '$d: s("bd*4, hh*4")');
});

test('solo silences the other rows', () => {
	assert.equal(after('bd*4, hh*8', { row: 0, solo: true }), '$d: s(stack("bd*4", "hh*8".hush()))');
});

test('a change names the sound: a new one gets its row, its length and its first step in one edit', () => {
	const code = 'const K = { Main: "bd*4", B: "~" }\n$kick: s("<Main@8>".pickRestart(K))\n';
	const write = (change: SequenceChange) => {
		const result = sequenceEdits(code, 0, 'B', change);
		return 'refused' in result ? result.refused : result.edits.map(({ insert }) => insert).join('|');
	};
	assert.match(write({ sound: 'bd', fresh: 16, edit: { step: 0 } }), /^bd/);
	assert.match(write({ sound: 'bd', fresh: 32, edit: { step: 4 } }), /^\{~ ~ ~ ~ bd .*\}%16$/);
	assert.equal(write({ sound: 'bd', edit: { solo: true } }), 'Not a change of bd', 'nothing but a step makes a row');
});

test('an empty clip has the sounds of the other clips on its pads', () => {
	const code = 'const K = { Main: "bd*4, hh*8", B: "~" }\n$kick: s("<Main@8>".pickRestart(K)).bank("mine")\n';
	const rack = readRack(code, 0);
	assert.ok(rack);
	assert.deepEqual(padSounds(readDrumPart(code, rack, 'B') ?? { drumRack: { sounds: [] } }), ['bd', 'hh']);
});
