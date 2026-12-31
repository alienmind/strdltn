import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Stores, takenVersion, takeVersion, versionLabel, sourceUrl } from './appVersion.ts';

test('a build between two releases is called by its commit, a release by its tag', () => {
	assert.equal(versionLabel('0.9.0', 'v0.9.0-beta.2-41-g126938e'), 'v0.9.0 (126938e)');
	assert.equal(versionLabel('0.9.0', 'v0.9.0-beta.2-41-g126938e-dirty'), 'v0.9.0 (126938e)');
	assert.equal(versionLabel('0.9.0', '126938e'), 'v0.9.0 (126938e)');
	assert.equal(versionLabel('0.9.0', 'v0.9.0-beta.3'), 'v0.9.0-beta.3');
	assert.equal(versionLabel('0.9.0', 'v0.9.0'), 'v0.9.0');
});

test('the version that was taken is the one that is read', async () => {
	const kept = new Map<string, Response>();
	const cache = { match: async (key: string) => kept.get(key)?.clone(), put: async (key: string, value: Response) => void kept.set(key, value) };
	const stores = { open: async () => cache } as unknown as Stores;
	assert.equal(await takenVersion(stores), undefined);
	await takeVersion(stores, 'one');
	await takeVersion(stores, 'two');
	assert.equal(await takenVersion(stores), 'two');
});

test('the source is the exact commit of the build', () => {
	assert.equal(sourceUrl('v0.9.0-beta.2-41-g126938e-dirty'), 'https://github.com/alienmind/strdltn/tree/126938e');
	assert.equal(sourceUrl('v0.9.0'), 'https://github.com/alienmind/strdltn/tree/v0.9.0');
});
