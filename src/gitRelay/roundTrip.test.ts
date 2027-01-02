import assert from 'node:assert/strict';
import test from 'node:test';
import { changes, commit } from '../shared/git/repo.ts';
import { GitHub } from '../shared/git/github.ts';
import { Relay } from '../shared/git/relayLine.ts';
import { push } from '../shared/git/send.ts';
import { cloned } from '../shared/git/testCopy.ts';
import { FakeAccount } from './fakeAccount.ts';
import { relay } from './relay.ts';
import { Seal } from './seal.ts';
import { DAY } from './session.ts';

const EDITOR = 'https://editor.example.com';
const KEY = btoa('k'.repeat(32));
const ENV = { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 's', GITHUB_APP: 'app', SESSION_KEY: KEY, EDITORS: EDITOR, USERS: '*' };

test('the editor commits and pushes through the real relay', async () => {
	const account = new FakeAccount();
	const repo = account.add('me/songs');
	await repo.commit('main', { 'a.strudel': 'one', 'kick.wav': new Uint8Array([0, 1, 2]) }, 'first');
	account.tokens.add('ghu_0');
	const grants = [{ repo: 'me/songs', until: Date.now() + DAY }];
	const cookie = await new Seal(KEY).close('session', { id: 'x', user: { id: 7, login: 'Me', name: 'My Name' }, access: 'ghu_0', accessEnds: Date.now() + DAY, refresh: '', ends: Date.now() + DAY, grants });
	const way = new Relay('https://git.example.com', (url, init) => {
		const length: Record<string, string> = typeof init.body === 'string' ? { 'content-length': String(new TextEncoder().encode(init.body).length) } : {};
		// What the browser adds by itself.
		return relay(new Request(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...length, origin: EDITOR, cookie: `__Host-session=${cookie}` } }), ENV, { fetch: account.fetch });
	});
	const copy = await cloned(repo);
	copy.github = new GitHub(way.line('me/songs'));
	assert.deepEqual(await copy.github.file(repo.files('main').get('kick.wav')!.sha), new Uint8Array([0, 1, 2]));
	copy.work.type('a.strudel', 'two \u00e4');
	copy.work.files.set('new hat.wav', { bytes: new Uint8Array([0, 200, 7]), written: 9 });
	await commit(copy, (await changes(copy)).map(({ path }) => path), 'ours');
	await push(copy);
	assert.deepEqual(repo.log('main'), ['ours', 'first']);
	assert.equal(repo.text('main', 'a.strudel'), 'two \u00e4');
	assert.deepEqual(repo.blobs.get(repo.files('main').get('new hat.wav')!.sha), new Uint8Array([0, 200, 7]));
	assert.deepEqual(repo.commits.get(repo.refs.get('main')!)!.author.email, '7+Me@users.noreply.github.com');
});
