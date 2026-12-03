import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubPack, safeRef } from './githubPack.ts';

test('a full github: name gives the repository, the commit and the folder', () => {
	assert.deepEqual(githubPack('github:alienmind/strdltn-template/d2fb81373ed250d5f71e1bedbfccebb59730dbd9/samples'), {
		repo: 'alienmind/strdltn-template',
		ref: 'd2fb81373ed250d5f71e1bedbfccebb59730dbd9',
		path: 'samples',
	});
});

test('the defaults are those of upstream: repository samples, branch main', () => {
	assert.deepEqual(githubPack('github:eddyflux'), { repo: 'eddyflux/samples', ref: 'main', path: '' });
	assert.deepEqual(githubPack('github:eddyflux/crate/'), { repo: 'eddyflux/crate', ref: 'main', path: '' });
});

test('a deeper folder keeps its slashes', () => {
	assert.equal(githubPack('github:a/b/main/x/y/')?.path, 'x/y');
});

test('anything else is not a github pack', () => {
	assert.equal(githubPack('https://example.com/strudel.json'), undefined);
	assert.equal(githubPack('github:'), undefined);
	assert.equal(githubPack('github:a/b/main/../etc'), undefined);
});

test('a ref that git could read as an option is refused', () => {
	assert.equal(safeRef('d2fb813'), true);
	assert.equal(safeRef('feature/x'), true);
	assert.equal(safeRef('--output=x'), false);
	assert.equal(safeRef('a..b'), false);
	assert.equal(safeRef(''), false);
});
