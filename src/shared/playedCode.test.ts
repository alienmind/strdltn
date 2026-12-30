import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlayedCode } from './playedCode.ts';

const SONG = '// @title A\n$a: s("bd").gain(slider(0.5, 0, 1))\n';

test('the code differs after an edit that is heard, until it is played', () => {
	const played = new PlayedCode();
	assert.equal(played.differs(SONG), false);
	played.reads(SONG);
	played.good();
	assert.equal(played.differs(SONG), false);
	const edited = SONG.replace('bd', 'hh');
	assert.equal(played.differs(edited), true);
	played.reads(edited);
	assert.equal(played.differs(edited), true, 'an evaluation that failed is not heard');
	played.good();
	assert.equal(played.differs(edited), false);
});

test('a slider, a comment and spaces are not a difference', () => {
	const played = new PlayedCode();
	played.reads(SONG);
	played.good();
	assert.equal(played.differs(SONG.replace('0.5', '0.72')), false);
	assert.equal(played.differs(`${SONG.replace('@title A', '@title B')}\n// @color red\n`), false);
	assert.equal(played.differs(SONG.replace('0, 1', '0, 2')), true);
});
