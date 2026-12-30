import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockCells, blockOf, inBlock, slotOf } from './sessionBlock.ts';

test('the rectangle between two cells, in any order', () => {
	const block = blockOf({ row: 3, column: 2 }, { row: 1, column: 1 }, 5);
	assert.deepEqual(block, { top: 1, bottom: 3, left: 1, right: 2 });
	assert.equal(blockCells(block, 5).length, 6);
	assert.ok(inBlock(block, { row: 2, column: 2 }) && !inBlock(block, { row: 0, column: 1 }));
	assert.equal(slotOf(block, { row: 3, column: 2 }), '2:1');
});

test('a block with a scene holds every part', () => {
	const block = blockOf({ row: 1, column: 5 }, { row: 1, column: 3 }, 5);
	assert.deepEqual(block, { top: 1, bottom: 1, left: 0, right: 5 });
	assert.deepEqual(blockCells(block, 5).map(({ column }) => column), [0, 1, 2, 3, 4]);
});
