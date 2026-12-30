import assert from 'node:assert/strict';
import { test } from 'node:test';
import { songFileName, songTitle } from './songTitle.ts';

test('the title of a song names its file', () => {
	const song = '// @title On My Way to Hell (AlienMind remix)\n// @by AlienMind\n';
	assert.equal(songTitle(song), 'On My Way to Hell (AlienMind remix)');
	assert.equal(songFileName(song), 'On My Way to Hell (AlienMind remix).strudel');
	assert.equal(songFileName('// @title ../../a:b?\n'), 'ab.strudel');
});

test('a song without a title', () => {
	assert.equal(songTitle('// @title\ns("bd")'), undefined);
	assert.equal(songFileName('s("bd")'), 'song.strudel');
});
