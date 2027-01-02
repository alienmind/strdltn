import assert from 'node:assert/strict';
import test from 'node:test';
import { blobHash, isLfsNote, textOf } from './bytes.ts';
import { isBranchName, isRepoName, isSafePath, isWorkflow } from './names.ts';
import { type Entry, fileChanges, joinTrees, type Tree, treeChanges, treeWith } from './tree.ts';

const tree = (files: Record<string, string>): Tree => new Map(Object.entries(files).map(([path, hash]): [string, Entry] => [path, { hash, mode: '100644' }]));
const files = (all: Record<string, string>) => new Map(Object.entries(all));
const bytes = (text: string) => new TextEncoder().encode(text);

test('a file has the name git gives it', async () => {
	// From `git hash-object`.
	assert.equal(await blobHash(bytes('')), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
	assert.equal(await blobHash(bytes('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('text is told from sound, with its mark and its line ends', () => {
	assert.equal(textOf(new Uint8Array([82, 73, 0, 1])), undefined);
	assert.equal(textOf(new Uint8Array([0xff, 0xfe, 65])), undefined);
	assert.equal(textOf(bytes('\ufeffa\r\n')), '\ufeffa\r\n');
	assert.equal(isLfsNote(bytes('version https://git-lfs.github.com/spec/v1\noid sha256:1')), true);
	assert.equal(isLfsNote(bytes('$: s("bd")')), false);
});

test('a path cannot leave its folder', () => {
	for (const path of ['a', 'a b/c.wav', '.github/x', 'ä/…', '.gitignore']) assert.ok(isSafePath(path), path);
	for (const path of ['', '/a', 'a/', 'a//b', '../a', 'a/../b', './a', 'a\\b', '.git/config', 'a/.GIT/hooks/x', 'a\nb', '__proto__', undefined, 1]) assert.ok(!isSafePath(path), String(path));
	assert.ok(isWorkflow('.github/workflows/x.yml') && isWorkflow('.GitHub/Workflows/x.yml') && !isWorkflow('.github/README.md'));
});

test('names of repositories and branches', () => {
	for (const name of ['a/b', 'some-body/song.strudel_1']) assert.ok(isRepoName(name), name);
	for (const name of ['a', 'a/b/c', 'a/..', '-a/b', 'a/b?x', 'a/b#', '../x']) assert.ok(!isRepoName(name), name);
	for (const name of ['main', 'feature/x', 'strdltn/web-1-20270102']) assert.ok(isBranchName(name), name);
	for (const name of ['', 'a..b', 'a b', '/a', 'a/', '.a', 'a.lock', 'a@{1}', '-a', 'a?', 'a/../b', '@']) assert.ok(!isBranchName(name), name);
});

test('what the user changed, without what is ignored or was never fetched', () => {
	const was: Tree = new Map([...tree({ a: '1', b: '2', c: '3' }), ['big.wav', { hash: '9', mode: '100644', left: 'lfs' }]]);
	assert.deepEqual(fileChanges(was, files({ a: '1', b: 'x', d: '4', 'tmp/x': '5' }), (path) => path.startsWith('tmp/')), [
		{ path: 'b', kind: 'changed' },
		{ path: 'c', kind: 'removed' },
		{ path: 'd', kind: 'added' },
	]);
});

test('a commit takes the chosen files only, and keeps what a file is', () => {
	const was: Tree = new Map<string, Entry>([['run.sh', { hash: '1', mode: '100755' }], ['b', { hash: '2', mode: '100644' }]]);
	const next = treeWith(was, files({ 'run.sh': '1b', c: '3' }), ['run.sh', 'b']);
	assert.deepEqual([...next], [['run.sh', { hash: '1b', mode: '100755' }]]);
	assert.deepEqual(treeChanges(was, next).map(({ path, kind }) => `${kind} ${path}`), ['removed b', 'changed run.sh']);
});

test('changes on one side each go together', () => {
	const joined = joinTrees(tree({ a: '1', b: '2', c: '3', d: '4' }), tree({ a: '1x', b: '2', d: '4', e: '5' }), tree({ a: '1', b: '2y', c: '3', f: '6' }));
	assert.ok('tree' in joined);
	assert.deepEqual([...joined.tree].map(([path, { hash }]) => path + hash), ['a1x', 'b2y', 'e5', 'f6']);
});

test('the same file changed on both sides is named, the same change is not', () => {
	assert.deepEqual(joinTrees(tree({ a: '1', b: '2', c: '3' }), tree({ a: 'x', b: 'z', c: '4' }), tree({ a: 'y', b: 'z' })), { both: ['a', 'c'] });
	assert.deepEqual(joinTrees(tree({}), tree({ a: '1' }), tree({ 'a/b': '2' })), { both: ['a/b'] });
});
