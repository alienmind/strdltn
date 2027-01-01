import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rackAddEdits } from './edits.ts';
import { readRack } from './read.ts';
import { rackSwapEdits } from './swapEdits.ts';

const swapped = (code: string, from: string, to: string): string => {
	const card = readRack(code, 0)?.cards.find(({ kind }) => kind === from)?.id ?? '';
	const result = rackSwapEdits(code, 0, card, (text) => rackAddEdits(text, 0, to));
	return 'refused' in result ? result.refused : result.edits.reduce((text, { from: at, to: end, insert }) => text.slice(0, at) + insert + text.slice(end), code);
};

test('a device takes the place of another in one edit, and the rest stays', () => {
	assert.match(swapped('$a: note("c2").s("saw").lpf(800).lpq(4).gain(.5)\n', 'lpf', 'hpf'), /^\$a: note\("c2"\)\.s\("saw"\)\.hpf\(.*\)\.gain\(\.5\)\n$/);
	assert.match(swapped('$a: s("bd*4").ply(2).gain(.5)\n', 'ply', 'rev'), /^\$a: s\("bd\*4"\)\.rev\(\)\.gain\(\.5\)\n$/);
});

test('a device that is there already is refused', () => {
	assert.match(swapped('$a: note("c2").s("saw").lpf(800).hpf(200)\n', 'lpf', 'hpf'), /already/);
});
