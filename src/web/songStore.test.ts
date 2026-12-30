import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SongStore } from './songStore.ts';

function memory(): Storage {
	const items = new Map<string, string>();
	return {
		get length() {
			return items.size;
		},
		clear: () => items.clear(),
		key: (index) => [...items.keys()][index] ?? null,
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: (key) => void items.delete(key),
	};
}

test('a song from a link does not replace the own one, and is gone in a new tab', () => {
	const own = memory();
	const store = new SongStore(own, memory());
	store.save({ text: 'mine', origin: 'own' });
	store.save({ text: 'theirs', origin: 'link' });
	assert.deepEqual(store.load(), { text: 'theirs', origin: 'link' });
	assert.equal(store.ownSong, 'mine');
	assert.deepEqual(new SongStore(own, memory()).load(), { text: 'mine', origin: 'own' });
});

test('a kept song is the own one from then on', () => {
	const store = new SongStore(memory(), memory());
	store.save({ text: 'theirs', origin: 'link' });
	store.save({ text: 'theirs', origin: 'own' });
	assert.deepEqual(store.load(), { text: 'theirs', origin: 'own' });
});

test('the link from before the sign-in is given once', () => {
	const tab = memory();
	tab.setItem('strdltn.pendingLink', '#~abc');
	const store = new SongStore(memory(), tab);
	assert.equal(store.takePendingLink(), '#~abc');
	assert.equal(store.takePendingLink(), '');
});
