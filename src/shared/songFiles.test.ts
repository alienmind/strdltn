import assert from 'node:assert/strict';
import test from 'node:test';
import { placeLabels, renamedFile, starterTrack, uniqueTrackName } from './songFiles.ts';

test('a new track gets the first free name', () => {
	assert.equal(uniqueTrackName([]), 'New Track.strudel');
	assert.equal(uniqueTrackName(['new track.strudel', 'New Track 2.strudel']), 'New Track 3.strudel');
});

test('the starter plays one kick with a title the Browser reads', () => {
	const text = starterTrack('New Track');
	assert.match(text, /^\/\/ @title New Track\n/);
	assert.match(text, /setcpm\(120\/4\)/);
	assert.match(text, /\$kick: s\("bd\*4"\)/);
});

test('a rename keeps .strudel and refuses folders and bad characters', () => {
	assert.deepEqual(renamedFile('Night Drive'), { name: 'Night Drive.strudel' });
	assert.deepEqual(renamedFile(' Night Drive.strudel '), { name: 'Night Drive.strudel' });
	assert.ok('error' in renamedFile(''));
	assert.ok('error' in renamedFile('a/b'));
	assert.ok('error' in renamedFile('what?'));
	assert.ok('error' in renamedFile('dot.'));
});

test('places are named by their last folder, with the parent when two clash', () => {
	assert.deepEqual(placeLabels(['songs', 'D:\\Music\\strudel\\']), ['songs', 'strudel']);
	assert.deepEqual(placeLabels(['a/songs', 'b/songs']), ['a/songs', 'b/songs']);
});
