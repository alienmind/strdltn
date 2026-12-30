import assert from 'node:assert/strict';
import test from 'node:test';
import { clipName } from './clipName.ts';

test('a typed name becomes one word the song can hold', () => {
	assert.equal(clipName('Verse'), 'Verse');
	assert.equal(clipName(' my verse 2 '), 'myVerse2');
	assert.equal(clipName('caf\u00e9 drop!'), 'cafeDrop');
	assert.equal(clipName('2nd'), undefined);
	assert.equal(clipName('...'), undefined);
});
