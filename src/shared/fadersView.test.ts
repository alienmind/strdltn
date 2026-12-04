import assert from 'node:assert/strict';
import test from 'node:test';
import { cablesOn, jackHint } from './fadersView.ts';

test('fadersView: the cables are on unless the setting is false', () => {
	assert.equal(cablesOn(undefined), true);
	assert.equal(cablesOn(true), true);
	assert.equal(cablesOn('no'), true);
	assert.equal(cablesOn(false), false);
});

test('fadersView: a jack says what a drag does, or that the cables are hidden', () => {
	assert.equal(jackHint(true, undefined), 'Drag onto another strip to duck it');
	assert.match(jackHint(true, 'kick on orbit 2'), /^Ducked by kick on orbit 2\. Drag to pull/);
	assert.match(jackHint(false, 'kick on orbit 2'), /^Cables are hidden/);
});
