import assert from 'node:assert/strict';
import test from 'node:test';
import { indexTags, snippetWords } from './tagEdits.ts';

test('tagEdits: a snippet takes words in and out of its file', () => {
	assert.deepEqual(snippetWords(['Tag/dark', 'Kind/drums'], ['Tag/fast'], ['Tag/dark']), ['fast']);
});

test('tagEdits: the index of a snippet keeps only the tags that are not words', () => {
	assert.deepEqual(indexTags(['Fav'], ['Tag/fast', 'Color/red'], [], true), ['Color/red', 'Fav']);
});

test('tagEdits: the index of any other item keeps every tag, sorted', () => {
	assert.deepEqual(indexTags(undefined, ['Tag/b', 'Tag/a'], [], false), ['Tag/a', 'Tag/b']);
	assert.deepEqual(indexTags(['Tag/a', 'Tag/b'], [], ['Tag/a'], false), ['Tag/b']);
});
