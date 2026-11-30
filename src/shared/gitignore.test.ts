import assert from 'node:assert/strict';
import test from 'node:test';
import { isIgnored, parseGitignore } from './gitignore.ts';

const rules = parseGitignore(['# scratch', 'node_modules/', 'tmp/', '*.vsix', '/firmware/', 'music/firmware/', 'build/**/*.wav', '!keep.vsix', ''].join('\n'));

test('a folder rule hides everything in it, at any depth unless anchored', () => {
	assert.equal(isIgnored(rules, 'tmp/a.strudel'), true);
	assert.equal(isIgnored(rules, 'music/tmp/x/y.wav'), true);
	assert.equal(isIgnored(rules, 'firmware/a.wasm'), true);
	assert.equal(isIgnored(rules, 'other/firmware/a.wasm'), false);
	assert.equal(isIgnored(rules, 'music/firmware/x.wasm'), true);
	assert.equal(isIgnored(rules, 'music/demo.strudel'), false);
	// A file named like a folder rule is not a folder.
	assert.equal(isIgnored(rules, 'tmp'), false);
});

test('globs, ** and negation', () => {
	assert.equal(isIgnored(rules, 'a/b/song.vsix'), true);
	assert.equal(isIgnored(rules, 'keep.vsix'), false);
	assert.equal(isIgnored(rules, 'build/x/y/take.wav'), true);
	assert.equal(isIgnored(rules, 'build/take.wav'), true);
	assert.equal(isIgnored(rules, 'other/take.wav'), false);
	assert.equal(isIgnored(parseGitignore(''), 'tmp/a'), false);
});
