import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoSong } from './demoSong.ts';

test('the demo is found under its new name first, then under its old one', () => {
	assert.equal(demoSong((path) => path.startsWith('demo')), 'demo-on-my-way-to-hell.strudel');
	assert.equal(demoSong((path) => path === 'demo.strudel'), 'demo.strudel');
	assert.equal(demoSong(() => false), undefined);
});
