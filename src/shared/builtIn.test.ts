import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type BuiltIn, builtInItems, builtInText, DEMO_SONG, isBuiltIn, songId } from './builtIn.ts';
import { songTitle } from './songTitle.ts';

const list = (folder: string) =>
	readdirSync(`content/${folder}`, { recursive: true, encoding: 'utf8' })
		.filter((path) => path.endsWith('.strudel'))
		.map((path) => ({ name: path.replaceAll('\\', '/').replace(/\.strudel$/, ''), text: readFileSync(`content/${folder}/${path}`, 'utf8') }));
const content: BuiltIn = {
	songs: [...list('demos').map((song) => ({ ...song, group: 'Demos' })), ...list('examples').map((song) => ({ ...song, group: 'Examples' }))],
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
	const ids = builtInItems(content, ['demo-on-my-way-to-hell.strudel', 'lib/drums/Four-on-the-floor.strudel']).map(({ id }) => id);
	assert.ok(!ids.includes(songId(DEMO_SONG)));
	assert.ok(ids.includes(songId('on-my-way-to-hell-live')));
	assert.ok(!ids.includes('built-in:snippet:drums/four-on-the-floor'));
});
