import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseArrangement } from './controls.ts';
import { blockGestures, partGesture } from './partGesture.ts';

const SONG = `const BASS = { Low: "c2*4", High: "c3*4" }
const HATS = { Hats: "hh*8" }
$bass: note("<Low@4 High@4 ~@4>".pickRestart(BASS))
$hats: s("<Hats@4 ~@4 Hats@4>".pickRestart(HATS))
$noise: stack(s("white"), s("pink")).late(rand)
`;

test('a block copied to the scene below, in every part, with the scenes kept', () => {
	const copy = (chain: number, key: string) => ({ chain, slot: `0:${chain}`, gesture: { op: 'copy' as const, start: 0, bars: 4, key } });
	const paste = (chain: number, to: number) => ({ chain, slot: `0:${chain}`, gesture: { op: 'paste' as const, to, bars: 4 } });
	const { code, board, refused } = blockGestures(SONG, [copy(0, 'Low'), copy(1, 'Hats'), paste(0, 4), paste(1, 4)], 'arrange', new Map());
	assert.match(code, /<Low@4 Low@4 ~@4>/);
	assert.match(code, /<Hats@4 Hats@4 Hats@4>/);
	assert.equal(parseArrangement(code).sections.length, 3);
	assert.deepEqual(refused, []);
	const later = blockGestures(code, [paste(0, 8), paste(1, 8)], 'arrange', board);
	assert.match(later.code, /<Low@4 Low@4 Low@4>/);
});

test('a part that cannot be copied is said once, and the others are done', () => {
	const gesture = { op: 'copy' as const, start: 0, bars: 4 };
	const { board, refused } = blockGestures(SONG, [{ chain: 0, slot: 'a', gesture }, { chain: 2, slot: 'b', gesture }, { chain: 3, slot: 'c', gesture }], 'arrange', new Map());
	assert.deepEqual([...board.keys()], ['a']);
	assert.equal(refused.length, 1);
});

test('a cell of a plain part taken out of a scene leaves clips with names, and the scenes', () => {
	const song = '// @length 8\n// INTRO 4, DROP 4 = 8 bars\n\n$kick: s("bd*4").gain(.8)\n';
	const result = partGesture(song, 0, { op: 'delete', start: 0, bars: 4 }, 'arrange', undefined, undefined, true);
	assert.ok('code' in result);
	assert.equal(result.code, '// @length 8\n// INTRO 4, DROP 4 = 8 bars\n\nconst KICK = { Kick: "bd*4" }\n$kick: s("<~@4 Kick@4>".pickRestart(KICK)).gain(.8)\n');
});
