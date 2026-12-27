import assert from 'node:assert/strict';
import { test } from 'node:test';
import { songSelectors } from './partRuns.ts';

test('a mask inside a clip adds no section bounds, a mask on a part does', () => {
	const inClip = songSelectors('$a: "<A@4 B@4>".pickRestart({ A: s("bd").mask("<1 0>"), B: s("sd") })');
	assert.equal(inClip.length, 1);
	assert.equal(songSelectors('$a: s("bd").mask("<1@4 0@4>")').length, 1);
});
