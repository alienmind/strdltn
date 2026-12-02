import assert from 'node:assert/strict';
import test from 'node:test';
import { mixerSongEdits } from './mixerSongEdits.ts';

const editsOf = (result: ReturnType<typeof mixerSongEdits>) => ('edits' in result ? result.edits : []);

const SONG = '$bass: note("c2").s("saw")\n$lead: note("c4").s("tri")\n';

test('mixerSongEdits: a color is one edit on its part', () => {
	const edits = editsOf(mixerSongEdits(SONG, { type: 'setColor', chain: 1, color: 'teal' }, 'all'));
	assert.equal(edits.length, 1);
	assert.ok(edits[0]?.insert.includes('teal'));
});

test('mixerSongEdits: a color on a part that is not there makes no edit', () => {
	assert.deepEqual(editsOf(mixerSongEdits(SONG, { type: 'setColor', chain: 9, color: 'teal' }, 'all')), []);
});
