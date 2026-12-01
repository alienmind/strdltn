import assert from 'node:assert/strict';
import test from 'node:test';
import { partBlocks } from './partBlocks.ts';
import { must } from './must.ts';

test('a block takes the comments right above its part and ends on its last line', () => {
	const song = ['setcps(0.5)', '', '// the low end', '// @color red', '$bass: note("c2")', '  .s("saw")', '  .lpf(400)', '', '$drums: s("bd*4")', ''].join('\n');
	const blocks = partBlocks(song);
	assert.deepEqual(
		blocks.map(({ name, fromLine, headLine, toLine }) => ({ name, fromLine, headLine, toLine })),
		[
			{ name: 'bass', fromLine: 2, headLine: 4, toLine: 6 },
			{ name: 'drums', fromLine: 8, headLine: 8, toLine: 8 },
		],
	);
	assert.ok(must(blocks[0], 'blocks[0]').color);
});

test('comments of the part above are not taken, and code that does not parse gives none', () => {
	const song = ['$a: s("bd")', '// about b', '$b: s("hh")'].join('\n');
	assert.deepEqual(
		partBlocks(song).map((b) => [b.fromLine, b.toLine]),
		[
			[0, 0],
			[1, 2],
		],
	);
	assert.deepEqual(partBlocks('$a: s("bd"'), []);
});
