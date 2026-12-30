import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrowserFilterState } from './browser.ts';
import { type CatalogItem, emptyUserIndex, songItem, soundItems } from './catalog.ts';
import { emptyOf, kindsOf, pathOf, placeFilter, placesIn, searchEverywhere, treeRows } from './places.ts';
import { searchItems } from './search.ts';

const drums = (bank: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${bank}_${['bd', 'sd', 'hh', 'cp'][i] ?? `x${i}`}`, type: 'sample', count: 1, tag: 'drum-machines' }));
const items: CatalogItem[] = [...soundItems([...drums('RolandTR909', 30), ...drums('RolandTR808', 30), { name: 'sawtooth', type: 'synth', count: 1 }]), songItem('one.strudel'), songItem('sets/two.strudel')];
const user = emptyUserIndex();
const at = (to: Partial<BrowserFilterState> = {}) => placeFilter(to);
const labels = (to: Partial<BrowserFilterState>) => placesIn(items, user, at(to))?.map(({ label, count }) => `${label} ${count}`);

test('the first screen is Favorites, the categories with something in them, and the saved searches', () => {
	const kept = { ...user, searches: [{ name: 'my kicks', query: 'kick', category: 'all' as const, chips: [] }] };
	assert.deepEqual(placesIn(items, kept, at())?.map(({ label }) => label), ['Favorites', 'Sounds', 'Drums', 'Plugins', 'Songs', 'my kicks']);
});

test('a long category shows its machines, a short one its items', () => {
	assert.deepEqual(labels({ category: 'drums' }), ['All of Drums 60', 'Roland TR-808 30', 'Roland TR-909 30']);
	assert.deepEqual(placesIn(items, user, at({ category: 'drums' }))?.map(({ bank }) => bank), [undefined, 'RolandTR808', 'RolandTR909']);
	assert.equal(labels({ category: 'songs' }), undefined);
	assert.deepEqual(labels({ category: 'plugins' }), ['All of Plugins 0', 'FM-1 Synths 0', 'WebCLAP 0']);
});

test('a group, all of a category, a search and a filter show items', () => {
	for (const to of [{ category: 'drums', group: 'RolandTR909' }, { category: 'drums', whole: true }, { query: 'kick' }, { chips: ['Drums/Kick'] }, { color: 1 }, { builtin: true }] as const) assert.equal(placesIn(items, user, at(to as Partial<BrowserFilterState>)), undefined);
});

test('the path leads back one step at a time', () => {
	assert.deepEqual(pathOf(at({ category: 'drums', group: 'RolandTR909' }), items, user).map(({ label }) => label), ['All', 'Drums', 'Roland TR-909']);
	assert.deepEqual(pathOf(at({ category: 'fm1' }), items, user).map(({ label }) => label), ['All', 'Plugins', 'FM-1 Synths']);
	assert.deepEqual(pathOf(at({ color: 1 }), items, user).map(({ label }) => label), ['All', 'Favorites']);
});

const found = (to: Partial<BrowserFilterState>) => {
	const filter = at(to);
	const path = pathOf(filter, items, user);
	const everywhere = searchEverywhere(items, filter, user);
	return { filter, path, everywhere, here: searchItems(items, filter, user) };
};

test('a search says how much there is of each kind, and where it looks', () => {
	const { filter, path, everywhere, here } = found({ category: 'drums', group: 'RolandTR909', query: 'kick' });
	assert.deepEqual(kindsOf(everywhere, here, filter, path).map(({ label, count, active }) => `${label} ${count}${active ? ' *' : ''}`), ['All 2', 'Roland TR-909 1 *', 'Drums 2']);
	const nothing = found({ category: 'songs', query: 'kick' });
	assert.deepEqual(kindsOf(nothing.everywhere, nothing.here, nothing.filter, nothing.path).map(({ label, active }) => `${label}${active ? ' *' : ''}`), ['All', 'Songs *', 'Drums']);
});

test('an empty list says where it looked and leads to what there is', () => {
	const { filter, path, everywhere } = found({ category: 'songs', query: 'kick' });
	const empty = emptyOf(filter, items, everywhere.items.length, path);
	assert.equal(empty.text, 'Nothing for "kick" in Songs.');
	assert.equal(empty.offer?.label, '2 in All: show them');
	assert.equal(emptyOf(at({ color: 1 }), items, 0, []).text, 'No favorites yet. Pick a sound and press the star.');
	assert.equal(emptyOf(at({ query: 'zz' }), items, 0, [{ label: 'All', to: {} }]).text, 'Nothing for "zz".');
	assert.equal(emptyOf(at(), [], 0, []).text, 'Loading...');
});

test('the tree unfolds the categories the user opened and marks the place', () => {
	const rows = treeRows(items, user, at({ category: 'drums', group: 'RolandTR909' }), new Set(['drums', 'plugins']));
	assert.deepEqual(rows.map(({ label, depth }) => `${depth} ${label}`), ['0 All', '0 Favorites', '0 Sounds', '0 Drums', '1 Roland TR-808', '1 Roland TR-909', '0 Plugins', '1 FM-1 Synths', '1 WebCLAP', '0 Songs']);
	assert.deepEqual(rows.filter(({ active }) => active).map(({ label }) => label), ['Roland TR-909']);
});
