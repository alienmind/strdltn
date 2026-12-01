import assert from 'node:assert/strict';
import test from 'node:test';
import { readRack } from './read.ts';
import { must } from '../must.ts';

test('the pieces of a chain are its code in order, each with the card that holds it', () => {
	const rack = readRack('$lead: note("c3 e3").s("sawtooth").fast(2).lpf(800).lpq(4)\n', 0)!;
	assert.deepEqual(
		rack.pieces.map((p) => [p.text, p.card]),
		[
			['note("c3 e3")', 'source'],
			['s("sawtooth")', 'src0'],
			['fast(2)', 'p0'],
			['lpf(800)', 'lpf'],
			['lpq(4)', 'lpf'],
		],
	);
});

test('a long piece shows as name(...), and its whole code stays for the tooltip', () => {
	const rack = readRack('$bass: note("c2 c2 eb2 g1 c2 c2 eb2 bb1 c2 c2").s("sawtooth")\n', 0)!;
	assert.equal(must(rack.pieces[0], 'pieces[0]').text, 'note(...)');
	assert.equal(must(rack.pieces[0], 'pieces[0]').full, 'note("c2 c2 eb2 g1 c2 c2 eb2 bb1 c2 c2")');
});

test('a call in a comment is a piece of its switched-off card; a call over two lines reads on one', () => {
	const rack = readRack('$a: s("bd*4")\n  .room(.3)/* .delay(.4) */\n', 0)!;
	assert.deepEqual(
		rack.pieces.map((p) => [p.text, p.bypassed]),
		[
			['s("bd*4")', false],
			['room(.3)', false],
			['delay(.4)', true],
		],
	);
});
