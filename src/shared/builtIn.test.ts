import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shippedSongs } from '../test/shippedSong.ts';
import { type BuiltIn, builtInItems, builtInText, DEMO_CLIPS, DEMO_SONG, isBuiltIn, songId, unpackContent } from './builtIn.ts';
import { songLink } from './shareLink.ts';
import { songTitle } from './songTitle.ts';

const list = (folder: string) =>
	readdirSync(`content/${folder}`, { recursive: true, encoding: 'utf8' })
		.filter((path) => path.endsWith('.strudel'))
		.map((path) => ({ name: path.replaceAll('\\', '/').replace(/\.strudel$/, ''), text: readFileSync(`content/${folder}/${path}`, 'utf8') }));
const content: BuiltIn = {
	songs: shippedSongs,
	snippets: list('snippets'),
};

test('every built-in song and snippet has a title and an id of its own', () => {
	const items = builtInItems(content, []);
	assert.equal(items.length, content.songs.length + content.snippets.length);
	assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
	for (const { name, text } of [...content.songs, ...content.snippets]) assert.ok(songTitle(text), `${name} has no @title`);
	for (const { id } of items) assert.ok(isBuiltIn(id) && builtInText(content, id), id);
});

test('the demo is there, and is found by what it says of itself', () => {
	const demo = builtInItems(content, []).find(({ id }) => id === songId(DEMO_SONG));
	assert.ok(demo?.text.includes('tinnitus'));
	assert.equal(demo?.place, 'builtin');
	assert.equal(demo?.path, undefined);
});

test('a file of the old template hides its built-in song or snippet', () => {
	const ids = builtInItems(content, ['demo-on-my-way-to-hell.strudel', 'examples/02-acid-techno.strudel', 'lib/drums/Four-on-the-floor.strudel']).map(({ id }) => id);
	assert.ok(!ids.includes(songId(DEMO_SONG)));
	assert.ok(!ids.includes(songId('acid-techno')));
	assert.ok(ids.includes(songId('on-my-way-to-hell-session')));
	assert.ok(!ids.includes('built-in:snippet:drums/four-on-the-floor'));
});

test('a song names the address of its file, and the two songs the first visit opens are there', () => {
	const rows = builtInItems(content, []);
	const source = (name: string) => rows.find(({ id }) => id === songId(name))?.fields?.find((field) => field.name === 'source')?.value;
	assert.equal(source(DEMO_SONG), 'https://github.com/alienmind/strdltn-demos/blob/main/on-my-way-to-hell/on-my-way-to-hell.strudel');
	assert.ok(source(DEMO_CLIPS));
});

test('a damaged song is left out and named, and the others stay', () => {
	const song = { group: 'Demos', source: 'https://example.com/' };
	const failed: string[] = [];
	const unpacked = unpackContent({ songs: [{ ...song, name: 'bad', link: '#~AAAA' }, { ...song, name: 'good', link: songLink('s("bd")', '') }], snippets: [] }, (name) => failed.push(name));
	assert.deepEqual(unpacked.songs, [{ ...song, name: 'good', text: 's("bd")' }]);
	assert.deepEqual(failed, ['bad']);
});
