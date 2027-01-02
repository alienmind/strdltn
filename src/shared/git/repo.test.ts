import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeGitHub } from './fakeGitHub.ts';
import { branchNames, changes, commit, commitChanges, commitDiff, discard, fileDiff, goBack, history, makeBranch, switchTo } from './repo.ts';
import { pull, push } from './send.ts';
import { branchOf, GitError, type Trouble, unpushed } from './state.ts';
import { cloned, type TestCopy } from './testCopy.ts';

const SOUND = new Uint8Array([82, 73, 70, 70, 0, 1, 2, 3]);

async function start() {
	const server = new FakeGitHub();
	await server.commit('main', { 'a.strudel': 'one\ntwo\n', 'b.strudel': 'bass\n', 'samples/kick.wav': SOUND, '.gitignore': 'tmp/\n' }, 'first');
	return { server, copy: await cloned(server) };
}
const shown = async (copy: TestCopy) => (await changes(copy)).map(({ kind, path }) => `${kind} ${path}`);
const offline = (copy: TestCopy, yes: boolean) => (copy.line.fault = () => (yes ? 'before' : undefined));
const fails = (work: Promise<unknown>, trouble: Trouble, paths?: string[]) =>
	assert.rejects(work, (error) => {
		assert.ok(error instanceof GitError, String(error));
		assert.equal(error.trouble, trouble);
		if (paths) assert.deepEqual(error.paths, paths);
		return true;
	});
async function change(copy: TestCopy, path: string, text: string, message: string) {
	copy.work.type(path, text);
	await commit(copy, [path], message);
}

test('a clone has the files, and nothing changed', async () => {
	const { copy } = await start();
	assert.equal(copy.work.text('a.strudel'), 'one\ntwo\n');
	assert.deepEqual(await copy.work.read('samples/kick.wav'), SOUND);
	assert.deepEqual(await shown(copy), []);
});

test('what cannot be a file here stays in the repository', async () => {
	const { server } = await start();
	await server.commit('main', { 'big.wav': 'version https://git-lfs.github.com/spec/v1\noid sha256:1\n' });
	const files = server.files('main');
	const { sha } = files.get('a.strudel')!;
	files.set('link', { path: 'link', mode: '120000', type: 'blob', sha });
	files.set('other', { path: 'other', mode: '160000', type: 'commit', sha });
	files.set('../evil', { path: '../evil', mode: '100644', type: 'blob', sha });
	files.set('.git/hooks/x', { path: '.git/hooks/x', mode: '100644', type: 'blob', sha });
	const copy = await cloned(server);
	assert.deepEqual([...copy.work.files.keys()].sort(), ['.gitignore', 'a.strudel', 'b.strudel', 'samples/kick.wav']);
	assert.deepEqual(await shown(copy), []);
	await change(copy, 'a.strudel', 'x', 'ours');
	await push(copy);
	assert.deepEqual(['link', 'other', '../evil', 'big.wav'].map((path) => server.files('main').has(path)), [true, true, true, true]);
});

test('an empty repository says what to do', async () => {
	await fails(cloned(new FakeGitHub()), 'refused');
});

test('changes, without the ignored ones, and their lines', async () => {
	const { copy } = await start();
	copy.work.type('a.strudel', 'one\nTWO\n');
	copy.work.type('new.strudel', 'new');
	copy.work.type('tmp/x', 'x');
	await copy.work.remove('b.strudel');
	assert.deepEqual(await shown(copy), ['changed a.strudel', 'removed b.strudel', 'added new.strudel']);
	const diff = await fileDiff(copy, 'a.strudel');
	assert.ok(diff.kind === 'text');
	assert.deepEqual(diff.hunks[0]!.lines.map(({ kind, text }) => `${kind} ${text}`), ['same one', 'removed two', 'added TWO']);
	assert.deepEqual(await fileDiff(copy, 'samples/kick.wav'), { kind: 'other', before: 8, after: 8 });
	await discard(copy, ['a.strudel', 'b.strudel', 'new.strudel']);
	assert.deepEqual(await shown(copy), []);
});

test('a commit takes the chosen files, and a push brings it to GitHub', async () => {
	const { server, copy } = await start();
	copy.work.type('a.strudel', 'changed');
	copy.work.type('samples/hat.wav', 'not chosen');
	copy.work.files.set('samples/new.wav', { bytes: new Uint8Array([0, 9, 9]), written: 99 });
	await copy.work.remove('b.strudel');
	await commit(copy, ['a.strudel', 'b.strudel', 'samples/new.wav'], ' less bass ');
	assert.equal(unpushed(copy.state), 1);
	assert.deepEqual(await shown(copy), ['added samples/hat.wav']);
	assert.deepEqual(await push(copy), { kind: 'same' });
	assert.equal(unpushed(copy.state), 0);
	assert.deepEqual(server.log('main'), ['less bass', 'first']);
	assert.equal(server.text('main', 'a.strudel'), 'changed');
	assert.deepEqual([...server.files('main').keys()].sort(), ['.gitignore', 'a.strudel', 'samples/kick.wav', 'samples/new.wav']);
});

test('a commit needs a message and a file', async () => {
	const { copy } = await start();
	await fails(commit(copy, ['a.strudel'], 'nothing changed'), 'refused');
	copy.work.type('a.strudel', 'x');
	await fails(commit(copy, ['a.strudel'], ' '), 'refused');
	await fails(commit(copy, ['../a'], 'outside'), 'refused');
});

test('a flight: commits, history and going back without a network, then a push', async () => {
	const { server, copy } = await start();
	await history(copy, 1);
	offline(copy, true);
	await change(copy, 'a.strudel', 'first take', 'take 1');
	await change(copy, 'a.strudel', 'second take', 'take 2');
	// What was committed is kept, whatever the file is now.
	copy.work.type('a.strudel', 'scribble');
	await fails(push(copy), 'offline');
	assert.equal(unpushed(copy.kept), 2);
	const log = await history(copy, 1);
	assert.deepEqual(log.map(({ message, local }) => `${message} ${local}`), ['take 2 true', 'take 1 true', 'first false']);
	await fails(goBack(copy, log[1]!.id), 'blocked', ['a.strudel']);
	await discard(copy, ['a.strudel']);
	await goBack(copy, log[1]!.id);
	assert.equal(copy.work.text('a.strudel'), 'first take');
	assert.deepEqual(await shown(copy), ['changed a.strudel']);
	copy.state = structuredClone(copy.kept);
	offline(copy, false);
	await push(copy);
	assert.deepEqual(server.log('main'), ['take 2', 'take 1', 'first']);
	assert.equal(server.text('main', 'a.strudel'), 'second take');
	assert.deepEqual(await shown(copy), ['changed a.strudel']);
});

test('a push cut off at any request is sent again, and nothing is there twice', async () => {
	for (const when of ['before', 'after'] as const) {
		for (let cut = 0; cut < 12; cut++) {
			const { server, copy } = await start();
			await change(copy, 'a.strudel', 'x', 'one');
			copy.work.files.set('s.wav', { bytes: new Uint8Array([0, 1]), written: 50 });
			await commit(copy, ['s.wav'], 'two');
			let asked = 0;
			copy.line.fault = () => (asked++ === cut ? when : undefined);
			const cutOff = await push(copy).then(() => false, () => true);
			// The page was closed: only what was kept is known.
			if (cutOff) copy.state = structuredClone(copy.kept);
			offline(copy, false);
			await change(copy, 'b.strudel', `after ${cut}`, 'three');
			assert.deepEqual(await push(copy), { kind: 'same' }, `${when} ${cut}`);
			assert.deepEqual(server.log('main'), ['three', 'two', 'one', 'first'], `${when} ${cut}`);
			assert.equal(unpushed(copy.state), 0);
		}
	}
});

test('our commits arrived, their answer did not, and somebody pushed on top', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'x', 'ours');
	copy.line.fault = (method) => (method === 'PATCH' ? 'after' : undefined);
	await fails(push(copy), 'offline');
	offline(copy, false);
	await server.commit('main', { 'a.strudel': 'on top' });
	assert.deepEqual(await push(copy), { kind: 'pulled', files: 1 });
	assert.deepEqual(server.log('main'), ['theirs', 'ours', 'first']);
	assert.equal(copy.work.text('a.strudel'), 'on top');
});

test('a pull brings their files, and leaves changes of other files alone', async () => {
	const { server, copy } = await start();
	copy.work.type('b.strudel', 'mine');
	await server.commit('main', { 'a.strudel': 'theirs', 'new/c.strudel': 'c', 'samples/kick.wav': undefined });
	assert.deepEqual(await pull(copy), { kind: 'pulled', files: 3 });
	assert.deepEqual(await shown(copy), ['changed b.strudel']);
	assert.equal(copy.work.text('new/c.strudel'), 'c');
	assert.equal(copy.work.files.has('samples/kick.wav'), false);
	assert.deepEqual(await pull(copy), { kind: 'same' });
});

test('a pull never writes over what is in no commit', async () => {
	const { server, copy } = await start();
	copy.work.type('a.strudel', 'mine');
	copy.work.type('tmp/x', 'an ignored file');
	copy.work.type('way', 'a file where a folder comes');
	await server.commit('main', { 'a.strudel': 'theirs', 'b.strudel': 'theirs', 'tmp/x': 'theirs', 'way/in': 'x' });
	await fails(pull(copy), 'blocked', ['a.strudel', 'tmp/x', 'way']);
	assert.equal(copy.work.text('a.strudel'), 'mine');
	assert.equal(copy.work.text('b.strudel'), 'bass\n');
});

test('a network that goes during a pull leaves the files as they were', async () => {
	const { server, copy } = await start();
	await server.commit('main', { 'a.strudel': 'theirs', 'b.strudel': 'theirs 2' });
	let files = 0;
	copy.line.fault = (_method, path) => (path.startsWith('git/blobs/') && files++ ? 'before' : undefined);
	await fails(pull(copy), 'offline');
	assert.deepEqual([copy.work.text('a.strudel'), copy.work.text('b.strudel')], ['one\ntwo\n', 'bass\n']);
});

test('commits on both sides, of other files: they are put together', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'ours', 'ours');
	await server.commit('main', { 'b.strudel': 'theirs', 'snare.wav': new Uint8Array([0, 5, 5]) });
	assert.deepEqual(await push(copy), { kind: 'joined', files: 2 });
	assert.equal(copy.work.text('b.strudel'), 'theirs');
	assert.equal(server.text('main', 'a.strudel'), 'ours');
	assert.equal(server.text('main', 'b.strudel'), 'theirs');
	assert.equal(server.commits.get(server.refs.get('main')!)!.parents.length, 2);
	assert.deepEqual(server.log('main').sort(), ["Merge branch 'main' of github.com/me/songs", 'first', 'ours', 'theirs']);
	assert.deepEqual(await shown(copy), []);
});

test('a pull that put both sides together can be pushed after a restart, also when they went on', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'ours', 'ours');
	await server.commit('main', { 'b.strudel': 'theirs', 'snare.wav': new Uint8Array([0, 5, 5]) });
	assert.equal((await pull(copy)).kind, 'joined');
	assert.equal(unpushed(copy.state), 2);
	copy.state = structuredClone(copy.kept);
	await server.commit('main', { 'd.strudel': 'more' });
	assert.equal((await push(copy)).kind, 'joined');
	assert.deepEqual([...server.files('main').keys()].sort(), ['.gitignore', 'a.strudel', 'b.strudel', 'd.strudel', 'samples/kick.wav', 'snare.wav']);
	assert.equal(unpushed(copy.state), 0);
});

test('the same file on both sides: our commits get a branch, and both stay', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'ours', 'ours');
	await server.commit('main', { 'a.strudel': 'theirs' });
	const met = await push(copy);
	assert.ok(met.kind === 'apart');
	assert.deepEqual([met.from, met.paths], ['main', ['a.strudel']]);
	assert.match(met.branch, /^strdltn\/web-\d{8}-\d{4}$/);
	assert.equal(server.text('main', 'a.strudel'), 'theirs');
	assert.equal(server.text(met.branch, 'a.strudel'), 'ours');
	assert.equal(copy.state.branch, met.branch);
	assert.equal(copy.work.text('a.strudel'), 'ours');
	await switchTo(copy, 'main');
	assert.equal(copy.work.text('a.strudel'), 'theirs');
	assert.equal(unpushed(copy.state), 0);
});

test('a history that was written again at GitHub takes nothing of ours away', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'ours', 'ours');
	await server.commit('main', { 'b.strudel': 'other' }, 'again', '');
	const met = await push(copy);
	assert.ok(met.kind === 'apart');
	assert.deepEqual(server.log('main'), ['again']);
	assert.equal(server.text(met.branch, 'a.strudel'), 'ours');
});

test('somebody pushes at the very moment we do', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'ours', 'ours');
	let once = true;
	const answer = server.answer.bind(server);
	server.answer = async (method, path, body) => {
		if (method === 'PATCH' && once) {
			once = false;
			await server.commit('main', { 'b.strudel': 'theirs' });
		}
		return answer(method, path, body);
	};
	assert.equal((await push(copy)).kind, 'joined');
	assert.equal(server.text('main', 'a.strudel'), 'ours');
	assert.equal(server.text('main', 'b.strudel'), 'theirs');
});

test('a new branch without a network, and its push', async () => {
	const { server, copy } = await start();
	offline(copy, true);
	await change(copy, 'a.strudel', 'x', 'on main');
	await makeBranch(copy, 'idea/one');
	await change(copy, 'a.strudel', 'y', 'on idea');
	await fails(makeBranch(copy, 'a..b'), 'refused');
	await switchTo(copy, 'main');
	assert.equal(copy.work.text('a.strudel'), 'x');
	assert.deepEqual(await branchNames(copy), { names: ['idea/one', 'main'], all: false });
	offline(copy, false);
	await push(copy);
	assert.equal(unpushed(copy.state), 0);
	assert.deepEqual(server.log('main'), ['on main', 'first']);
	assert.deepEqual(server.log('idea/one'), ['on idea', 'on main', 'first']);
});

test('a branch of GitHub: changes come along, unless the branch has another version of the file', async () => {
	const { server, copy } = await start();
	await server.commit('other', { 'b.strudel': 'other' }, 'other', server.refs.get('main'));
	assert.deepEqual((await branchNames(copy)).names, ['main', 'other']);
	copy.work.type('b.strudel', 'mine');
	await fails(switchTo(copy, 'other'), 'blocked', ['b.strudel']);
	await discard(copy, ['b.strudel']);
	copy.work.type('a.strudel', 'mine');
	await switchTo(copy, 'other');
	assert.deepEqual([copy.work.text('a.strudel'), copy.work.text('b.strudel')], ['mine', 'other']);
	assert.equal(branchOf(copy.state).name, 'other');
	await fails(switchTo(copy, 'none'), 'missing');
});

test('a branch that was deleted at GitHub comes back with the next push, and a pull says it', async () => {
	const { server, copy } = await start();
	server.refs.delete('main');
	await fails(pull(copy), 'missing');
	await change(copy, 'a.strudel', 'x', 'ours');
	await push(copy);
	assert.deepEqual(server.log('main'), ['ours', 'first']);
});

test('what a commit changed, here and at GitHub, and going back to an old one', async () => {
	const { server, copy } = await start();
	await change(copy, 'a.strudel', 'x', 'ours');
	await push(copy);
	await change(copy, 'b.strudel', 'y', 'not pushed');
	const [local, ours, first] = await history(copy, 1);
	assert.deepEqual(await commitChanges(copy, local!.id), [{ path: 'b.strudel', kind: 'changed' }]);
	assert.deepEqual(await commitChanges(copy, ours!.id), [{ path: 'a.strudel', kind: 'changed' }]);
	assert.equal((await commitChanges(copy, first!.id)).length, 4);
	const diff = await commitDiff(copy, ours!.id, 'a.strudel');
	assert.ok(diff.kind === 'text' && diff.hunks[0]!.lines.some(({ kind, text }) => kind === 'added' && text === 'x'));
	await goBack(copy, first!.id);
	assert.deepEqual([copy.work.text('a.strudel'), copy.work.text('b.strudel')], ['one\ntwo\n', 'bass\n']);
	await commit(copy, ['a.strudel', 'b.strudel'], 'back');
	await push(copy);
	assert.deepEqual(server.log('main'), ['back', 'not pushed', 'ours', 'first']);
	assert.equal(server.text('main', 'a.strudel'), 'one\ntwo\n');
});

test('a branch that is protected: the push says so, and a new branch takes the commits there', async () => {
	const { server, copy } = await start();
	server.closed = 'main';
	await change(copy, 'a.strudel', 'x', 'ours');
	await fails(push(copy), 'refused');
	assert.equal(unpushed(copy.state), 1);
	await makeBranch(copy, 'mine');
	await push(copy);
	assert.deepEqual(server.log('mine'), ['ours', 'first']);
	assert.deepEqual(server.log('main'), ['first']);
});

test('what could never be pushed is not committed', async () => {
	const { copy } = await start();
	copy.work.type('.github/workflows/x.yml', 'run');
	await fails(commit(copy, ['.github/workflows/x.yml'], 'x'), 'refused', ['.github/workflows/x.yml']);
	copy.work.type('a.strudel', 'x');
	await fails(commit(copy, ['a.strudel'], 'm'.repeat(10_001)), 'refused');
	assert.equal(unpushed(copy.state), 0);
});

test('a file that changes while it is committed is pushed as it was read', async () => {
	const { server, copy } = await start();
	copy.work.type('a.strudel', 'early');
	const read = copy.work.read.bind(copy.work);
	let asked = 0;
	copy.work.read = async (path) => {
		if (path === 'a.strudel' && ++asked === 2) copy.work.type('a.strudel', 'late');
		return read(path);
	};
	await commit(copy, ['a.strudel'], 'ours');
	await push(copy);
	assert.equal(server.text('main', 'a.strudel'), 'late');
	assert.deepEqual(await shown(copy), []);
});
