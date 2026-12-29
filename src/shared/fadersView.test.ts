import assert from 'node:assert/strict';
import test from 'node:test';
import { duckHint, extraOn, jackHint } from './fadersView.ts';

test('fadersView: cables and scopes are hidden unless the setting is true', () => {
	assert.equal(extraOn(undefined), false);
	assert.equal(extraOn('yes'), false);
	assert.equal(extraOn(true), true);
});

test('fadersView: a jack says what a drag does', () => {
	assert.equal(jackHint(undefined), 'Drag onto another strip to duck it');
	assert.match(jackHint('kick on orbit 2'), /^Ducked by kick on orbit 2\. Drag to pull/);
});

test('fadersView: the duck mark says both ways, and is not there without a duck', () => {
	assert.equal(duckHint([], []), undefined);
	assert.equal(duckHint([2, 4], []), 'Ducks orbit 2, 4');
	assert.equal(duckHint([2], ['kick']), 'Ducks orbit 2.\nDucked by kick');
});
