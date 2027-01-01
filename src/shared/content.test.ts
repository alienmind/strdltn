import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shippedSongs } from '../test/shippedSong.ts';
import { packAddress } from './packs.ts';
import { songTitle } from './songTitle.ts';

const snippets = readdirSync('content/snippets', { recursive: true, encoding: 'utf8' })
	.filter((path) => path.endsWith('.strudel'))
	.map((path) => ({ name: path.replaceAll('\\', '/').replace(/\.strudel$/, ''), text: readFileSync(`content/snippets/${path}`, 'utf8') }));
const all = [...shippedSongs, ...snippets];

test('every song and snippet that comes with strdltn has a title', () => {
	assert.ok(shippedSongs.length >= 15 && snippets.length > 15);
	assert.deepEqual(all.filter(({ text }) => !songTitle(text)).map(({ name }) => name), []);
});

test('no two of them have the same file name: the user\'s file hides a built-in one by it', () => {
	const names = all.map(({ name }) => name.split('/').at(-1));
	assert.deepEqual(names.filter((name, at) => names.indexOf(name) !== at), []);
});

test('every song names its license', () => {
	assert.deepEqual(shippedSongs.filter(({ text }) => !/^\/\/ @license \S/m.test(text)).map(({ name }) => name), []);
});

test('the samples of our own are loaded from the repository of the songs', () => {
	const own = shippedSongs.flatMap(({ text }) => [...text.matchAll(/samples\('(github:alienmind\/[^']+)'\)/g)].map(([, source]) => source ?? ''));
	assert.ok(own.length);
	for (const source of own) assert.equal(packAddress(source)?.map, 'https://raw.githubusercontent.com/alienmind/strdltn-demos/main/sea-of-souls/samples/strudel.json');
});
