import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eachArg } from './args.ts';
import { Place } from './place.ts';

const toKey = (value: unknown) => (value instanceof Place ? value.key : value);

test('a place is changed as an argument and as a value of a plain object, and nothing else is', () => {
	const place = Place.onDisk('/songs/a.strudel');
	const plain = { part: 'bass' };
	const out = eachArg([place, { uri: place, line: 3 }, plain, 7, undefined], toKey);
	assert.deepEqual(out, [place.key, { uri: place.key, line: 3 }, plain, 7, undefined]);
	assert.equal(out[2], plain);
});
