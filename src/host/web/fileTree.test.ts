import assert from 'node:assert/strict';
import test from 'node:test';
import { FileTree } from './fileTree.ts';

const page = new Map([
	['/songs/demo.strudel', { text: 'demo', size: 4 }],
	['/songs/lib/bass.strudel', { text: 'bass', size: 4 }],
]);
const bytes = (text: string) => new TextEncoder().encode(text);

test('a folder lists the files of the page and of the user once', () => {
	const tree = new FileTree(page);
	tree.write('/songs/mine.strudel', bytes('x'), 1);
	tree.write('/songs/demo.strudel', bytes('changed'), 2);
	assert.deepEqual(tree.list('/songs')?.sort((a, b) => a.name.localeCompare(b.name)), [
		{ name: 'demo.strudel', folder: false },
		{ name: 'lib', folder: true },
		{ name: 'mine.strudel', folder: false },
	]);
	assert.deepEqual(tree.stat('/songs/demo.strudel'), { folder: false, size: 7, mtime: 2, own: true, page: true });
	assert.equal(tree.list('/nothing'), undefined);
});

test('a deleted file of the page stays away, and comes back with restore', () => {
	const tree = new FileTree(page);
	assert.deepEqual(tree.remove('/songs/lib'), ['/songs/lib/bass.strudel']);
	const again = new FileTree(page, [['/songs/lib/bass.strudel', { gone: true }]]);
	for (const one of [tree, again]) {
		assert.equal(one.file('/songs/lib/bass.strudel'), undefined);
		assert.equal(one.stat('/songs/lib'), undefined);
		assert.deepEqual(one.restore('/songs/lib/bass.strudel'), ['/songs/lib/bass.strudel']);
		assert.ok(one.stat('/songs/lib')?.folder);
	}
});

test('an empty folder is there until it is removed', () => {
	const tree = new FileTree(page);
	assert.deepEqual(tree.makeFolder('/songs/new'), ['/songs/new']);
	assert.deepEqual(tree.list('/songs/new'), []);
	assert.deepEqual(tree.makeFolder('/songs/lib'), []);
	assert.deepEqual(tree.remove('/songs/new'), ['/songs/new']);
	assert.equal(tree.stat('/songs/new'), undefined);
});
