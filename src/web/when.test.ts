import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holds } from './when.ts';

const context = (key: string) => ({ view: 'strdltn.mixer', 'strdltn.viewMode': 'session', on: true, 'config.strdltn.faders.cables': false })[key];

test('a clause of the manifest is read as VS Code reads it', () => {
	for (const [when, expected] of [
		[undefined, true],
		['false', false],
		['on', true],
		['!on', false],
		['view == strdltn.mixer && !config.strdltn.faders.cables', true],
		['view == strdltn.mixer && config.strdltn.faders.cables', false],
		['(view == strdltn.other || on) && strdltn.viewMode != arrangement', true],
		['strdltn.viewMode =~ /^(arrangement|session)$/', true],
		['strdltn.viewMode =~ /^code$/', false],
		['none == x || none', false],
	] as const)
		assert.equal(holds(when, context), expected, String(when));
});
