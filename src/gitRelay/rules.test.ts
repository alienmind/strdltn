import assert from 'node:assert/strict';
import test from 'node:test';
import { allowed } from './rules.ts';

const A = 'a'.repeat(40);
const author = { name: 'Me', email: 'me@example.com' };
const rule = (method: string, path: string) => allowed(method, path.split('?')[0]!, new URLSearchParams(path.split('?')[1]), author);
const body = (method: string, path: string, given: unknown) => rule(method, path)?.body?.(given);

test('what may be read', () => {
	for (const path of ['', 'git/matching-refs/heads/', 'git/ref/heads/feature/x', `git/commits/${A}`, `git/trees/${A}?recursive=1`, `git/blobs/${A}`, `compare/${A}...${A}`, `commits?sha=${A}&page=2`]) assert.ok(rule('GET', path), path);
	const closed = ['hooks', 'keys', 'contents/a', 'actions/secrets', 'git/refs', 'git/ref/tags/x', 'git/ref/heads/../../hooks', 'git/ref/heads/%2e%2e/x', 'git/ref/heads/%', `git/blobs/${A}/..`, 'git/trees/main', 'commits', 'commits?sha=main', `commits?sha=${A}&page=x`, `compare/${A}..${A}`];
	for (const path of closed) assert.equal(rule('GET', path), undefined, path);
});

test('nothing can be removed, and no other method goes through', () => {
	for (const method of ['DELETE', 'PUT', 'HEAD']) for (const path of ['', 'git/refs/heads/main', 'git/blobs', 'contents/a']) assert.equal(rule(method, path), undefined);
	for (const path of ['', 'forks', 'merges', 'issues', 'pulls', 'git/tags', 'dispatches', 'git/refs/heads/main']) assert.equal(rule('POST', path), undefined, path);
	assert.equal(rule('PATCH', ''), undefined);
	assert.equal(rule('PATCH', 'git/refs/tags/v1'), undefined);
});

test('a branch moves without force, whatever is asked', () => {
	assert.deepEqual(body('PATCH', 'git/refs/heads/main', { sha: A, force: true }), { sha: A, force: false });
	assert.equal(body('PATCH', 'git/refs/heads/main', { sha: 'main' }), undefined);
	assert.deepEqual(body('POST', 'git/refs', { ref: 'refs/heads/x/y', sha: A, more: 1 }), { ref: 'refs/heads/x/y', sha: A });
	for (const ref of ['refs/tags/x', 'heads/x', 'refs/heads/', 'refs/heads/a..b', 'refs/heads/../tags/x']) assert.equal(body('POST', 'git/refs', { ref, sha: A }), undefined, ref);
});

test('a commit is by the user who signed in, and has one or two parents', () => {
	const given = { message: 'm', tree: A, parents: [A], date: '2027-01-02T10:00:00Z', author: { name: 'Somebody', email: 'x@example.com' }, committer: {}, signature: 'x' };
	assert.deepEqual(body('POST', 'git/commits', given), { message: 'm', tree: A, parents: [A], author: { ...author, date: given.date } });
	for (const wrong of [{ parents: [] }, { parents: [A, A, A] }, { message: ' ' }, { message: 1 }, { date: 'now' }, { tree: 'x' }]) assert.equal(body('POST', 'git/commits', { ...given, ...wrong }), undefined);
	assert.equal(body('POST', 'git/commits', null), undefined);
});

test('a list of files holds files only, in their folder, and no workflow', () => {
	const files = (...tree: unknown[]) => body('POST', 'git/trees', { base_tree: A, tree });
	assert.deepEqual(files({ path: 'a', mode: '100644', type: 'tree', sha: A }, { path: 'b', mode: '100755', content: 'x' }, { path: 'c', mode: '100644', sha: null }), {
		base_tree: A,
		tree: [{ path: 'a', mode: '100644', type: 'blob', sha: A }, { path: 'b', mode: '100755', type: 'blob', content: 'x' }, { path: 'c', mode: '100644', type: 'blob', sha: null }],
	});
	for (const wrong of [{ path: '../a' }, { path: '.git/config' }, { path: '.github/workflows/x.yml' }, { mode: '120000' }, { mode: '040000' }, { sha: 'x' }, { content: 'both' }]) assert.equal(files({ path: 'a', mode: '100644', sha: A, ...wrong }), undefined, JSON.stringify(wrong));
	assert.equal(files(), undefined);
	assert.equal(body('POST', 'git/trees', { tree: [{ path: 'a', mode: '100644', sha: A }] }), undefined);
});
