import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyUserIndex } from './catalog.ts';
import { mergePlugins, pluginItems, PLUGINS, readPluginCatalog } from './pluginCatalog.ts';
import { filterItems, groupItems } from './search.ts';

const sha256 = 'a'.repeat(64);
const entry = { id: 'com.example.delay', name: 'A Delay', vendor: 'Somebody', version: '2.0', license: 'MIT', features: ['audio-effect'], url: 'delay/2.0/delay.wasm', sha256 };
const installed = { id: 'com.example.delay', name: 'A Delay', vendor: 'Somebody', version: '1.0', features: ['audio-effect'], file: 'b'.repeat(64), hasPage: true, from: 'C:/delay.wasm' };

test('a catalog is read with addresses relative to it', () => {
	const [read] = readPluginCatalog({ plugins: [entry] }, 'https://plugins.example.com/catalog.json');
	assert.equal(read?.url, 'https://plugins.example.com/delay/2.0/delay.wasm');
	assert.equal(read?.name, 'A Delay');
});

test('an entry without a hash, an id or an https address is left out', () => {
	const bad = [{ ...entry, sha256: undefined }, { ...entry, id: '../x y' }, { ...entry, url: 'http://example.com/a.wasm' }, { ...entry, url: 'file:///a.wasm' }, null, 3];
	assert.deepEqual(readPluginCatalog({ plugins: bad }), []);
	assert.deepEqual(readPluginCatalog('nothing'), []);
});

test('an entry of the catalog replaces the built-in one of its id', () => {
	const newer = readPluginCatalog({ plugins: [{ ...entry, id: PLUGINS[0]?.id, version: '9' }] });
	assert.deepEqual(mergePlugins(PLUGINS, newer).map((plugin) => plugin.version), ['9']);
});

test('the built-in entries pass the same reading', () => {
	assert.deepEqual(readPluginCatalog({ plugins: PLUGINS }), PLUGINS);
});

test('rows: installed first, then available with the featured one before the alphabet', () => {
	const catalog = mergePlugins(PLUGINS, readPluginCatalog({ plugins: [entry, { ...entry, id: 'com.example.a', name: 'AAA' }] }));
	const groups = groupItems(pluginItems([installed], catalog), false);
	assert.deepEqual(
		groups.map((group) => [group.label, group.items.map((item) => item.label)]),
		[
			['Installed', ['A Delay']],
			['Available', ['DAWCamWeb', 'AAA']],
		],
	);
	assert.ok(groups[0]?.items[0]?.fields?.some((field) => field.value === 'v2.0, another build'));
});

test('a search finds a plugin by what it does, its maker and its tags', () => {
	const items = pluginItems([], PLUGINS);
	const find = (query: string) => filterItems(items, { query, category: 'webclap', chips: [] }, emptyUserIndex()).length;
	assert.deepEqual([find('camera'), find('alienmind'), find('#screen'), find('dcw'), find('reverb')], [1, 1, 1, 1, 0]);
	assert.equal(filterItems(items, { query: '', category: 'plugins', chips: [] }, emptyUserIndex()).length, 1);
	assert.equal(filterItems(items, { query: '', category: 'fm1', chips: [] }, emptyUserIndex()).length, 0);
});
