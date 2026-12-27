import assert from 'node:assert/strict';
import test from 'node:test';
import { must } from '../must.ts';
import { headLine } from './headLine.ts';
import { readRack } from './read.ts';

const line = (code: string, kind: string) => headLine(must(must(readRack(`$a: ${code}\n`, 0)).cards.find((c) => c.kind === kind)));

test('a text the call is given stands beside the title, as in the code', () => {
	assert.equal(line('s("hh*8").mask("<1 [1 0]>")', 'mask'), '(mask: "<1 [1 0]>")'.replace('mask: ', ''));
	assert.match(line('s("bd*4").jux(rev)', 'jux'), /^\((value: )?rev\)$/);
	assert.equal(line('s("bd*4")', 'source'), '("bd*4")');
	assert.equal(line('xfade(s("bd*4"), "<0 .5 1>", s("hh*8"))', 'source'), '(pos: "<0 .5 1>")');
});

test('a device of several calls lists them', () => {
	assert.equal(line('s("bd").attack(.1).gain(.5)', 'adsr'), 'attack, gain');
});
