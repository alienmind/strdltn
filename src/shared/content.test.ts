import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { songTitle } from './songTitle.ts';

const files = ['demos', 'examples', 'snippets'].flatMap((folder) => readdirSync(`content/${folder}`, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.strudel')).map((path) => `content/${folder}/${path}`));
const text = (path: string) => readFileSync(path, 'utf8');

test('every song and snippet that comes with strdltn has a title', () => {
	assert.ok(files.length > 30);
	assert.deepEqual(files.filter((path) => !songTitle(text(path))), []);
});

test('no two of them have the same file name: the user\'s file hides a built-in one by it', () => {
	const names = files.map((path) => path.split(/[\\/]/).at(-1));
	assert.deepEqual(names.filter((name, at) => names.indexOf(name) !== at), []);
});

test('every demo names its license', () => {
	assert.deepEqual(files.filter((path) => path.startsWith('content/demos/') && !/^\/\/ @license \S/m.test(text(path))), []);
});
