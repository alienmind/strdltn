// Cases for what a row of the Browser says, in rowText.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrowserFilterState } from './browser.ts';
import { type CatalogItem, type SavedSearch, renderItem, songItem } from './catalog.ts';
import { describeSearch, iconOf, isSavedSearch, variationLabel } from './rowText.ts';

const sample = { ...songItem('a.strudel'), kind: 'sound', label: 'bd', category: 'drums', variations: ['kick'] } as CatalogItem;

test('variationLabel names a variation by its name, else its number', () => {
	assert.equal(variationLabel(sample, 0), 'bd:kick');
	assert.equal(variationLabel(sample, 3), 'bd:3');
});

test('iconOf is the kind, a render, or the category of a sound', () => {
	assert.equal(iconOf(songItem('a.strudel')), 'song');
	assert.equal(iconOf(renderItem('a.wav', 'a.strudel')), 'render');
	assert.equal(iconOf(sample), 'drum');
});

const search: SavedSearch = { name: 'kicks', query: 'kick', category: 'drums', color: 2, chips: ['909'] };
const filter: BrowserFilterState = { category: 'drums', query: 'kick', color: 2, chips: ['909'] };

test('describeSearch says the query, the category, the color name and the chips', () => {
	assert.equal(describeSearch(search, ['Red', 'Orange']), '"kick", drums, Orange, 909');
});

test('isSavedSearch is true only for the same filter', () => {
	assert.equal(isSavedSearch(search, filter), true);
	assert.equal(isSavedSearch(search, { ...filter, chips: [] }), false);
});
