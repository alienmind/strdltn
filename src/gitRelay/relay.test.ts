import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeAccount } from './fakeAccount.ts';
import { relay } from './relay.ts';
import { GRANT_MS, SESSION_MS } from './session.ts';
import type { Env } from './settings.ts';

const HOST = 'https://git.example.com';
const EDITOR = 'https://editor.example.com';
const ENV: Env = { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'the-secret', GITHUB_APP: 'our-app', SESSION_KEY: btoa('k'.repeat(32)), EDITORS: `${EDITOR},https://other.example.com`, USERS: 'me' };

/** A browser with its cookies, and the relay with its GitHub. */
class Visit {
	readonly account = new FakeAccount();
	readonly cookies = new Map<string, string>();
	now = Date.UTC(2027, 0, 2);
	env = ENV;

	async ask(method: string, path: string, { headers = {}, body }: { headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
		const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
		const length: Record<string, string> = body ? { 'content-length': String(body.length) } : {};
		const answer = await relay(new Request(HOST + path, { method, headers: { ...(cookie ? { cookie } : {}), ...length, ...headers }, ...(body ? { body } : {}) }), this.env, { fetch: this.account.fetch, now: () => this.now });
		for (const line of answer.headers.getSetCookie()) {
			assert.match(line, /^__Host-[\w-]+=[^;]*; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
			const [name = '', value = ''] = line.split(';')[0]!.split(/=(.*)/s);
			if (line.endsWith('Max-Age=0')) this.cookies.delete(name);
			else this.cookies.set(name, value);
		}
		return answer;
	}
	/** As the page of the editor asks. */
	editor(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
		return this.ask(method, path, { headers: { origin: EDITOR, 'x-strdltn-git': '1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
	}
	async signIn(back = EDITOR) {
		const start = await this.ask('GET', `/signin?back=${encodeURIComponent(back)}`);
		const github = new URL(start.headers.get('location')!);
		return { github, answer: await this.ask('GET', `/callback?code=good&state=${github.searchParams.get('state')}`) };
	}
	async page(path = '/repos') {
		const answer = await this.ask('GET', path);
		const text = await answer.text();
		return { answer, text, form: /name="form" value="([^"]+)"/.exec(text)?.[1] ?? '' };
	}
	choose(form: string, repos: string[], origin = HOST) {
		const body = new URLSearchParams([['form', form], ...repos.map((repo): [string, string] => ['repo', repo])]).toString();
		return this.ask('POST', '/repos', { headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body });
	}
	async ready() {
		this.account.add('me/secret');
		const repo = this.account.add('me/songs');
		await repo.commit('main', { 'a.strudel': 'x' }, 'first');
		await this.signIn();
		await this.choose((await this.page()).form, ['me/songs']);
		return repo;
	}
}
const codeOf = async (answer: Response) => `${answer.status} ${((await answer.json()) as { code?: string }).code}`;

test('without all its settings there is nothing', async () => {
	for (const name of Object.keys(ENV) as (keyof Env)[]) {
		const visit = new Visit();
		visit.env = { ...ENV, [name]: undefined };
		assert.equal((await visit.editor('GET', '/status')).status, 404, name);
		assert.equal((await visit.ask('GET', '/signin')).status, 404, name);
	}
	const visit = new Visit();
	visit.env = { ...ENV, EDITORS: 'https://*.example.com/path' };
	assert.equal((await visit.editor('GET', '/status')).status, 404);
});

test('the sign-in goes to GitHub with a proof, and ends at the page to choose', async () => {
	const visit = new Visit();
	const { github, answer } = await visit.signIn();
	assert.equal(github.origin + github.pathname, 'https://github.com/login/oauth/authorize');
	assert.equal(github.searchParams.get('redirect_uri'), `${HOST}/callback`);
	assert.equal(github.searchParams.get('code_challenge_method'), 'S256');
	assert.match(github.searchParams.get('code_challenge')!, /^[\w-]{43}$/);
	assert.equal(answer.headers.get('location'), `/repos?back=${encodeURIComponent(EDITOR)}`);
	const { code_verifier } = JSON.parse(visit.account.asked[0]!.body) as Record<string, string>;
	const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code_verifier))).toString('base64url');
	assert.equal(digest, github.searchParams.get('code_challenge'));
});

test('a sign-in that somebody else began is not taken', async () => {
	const visit = new Visit();
	assert.equal((await visit.ask('GET', '/callback?code=good&state=x')).status, 400);
	await visit.ask('GET', '/signin');
	assert.equal((await visit.ask('GET', '/callback?code=good&state=x')).status, 400);
	assert.equal(visit.account.asked.length, 0);
	assert.ok(!visit.cookies.has('__Host-session'));
});

test('only the users that are named, and their token is ended', async () => {
	const visit = new Visit();
	visit.account.login = 'Stranger';
	assert.equal((await visit.signIn()).answer.status, 403);
	assert.ok(!visit.cookies.has('__Host-session'));
	assert.equal(visit.account.tokens.size, 0);
	visit.env = { ...ENV, USERS: '*' };
	assert.equal((await visit.signIn()).answer.status, 303);
});

test('no answer and no cookie shows a token or the secret', async () => {
	const visit = new Visit();
	await visit.ready();
	const answers = [await visit.editor('GET', '/session'), await visit.editor('POST', '/refresh'), await visit.editor('GET', '/repos/me/songs/git/ref/heads/main'), await visit.ask('GET', '/repos')];
	const seen = [...visit.cookies.values(), ...(await Promise.all(answers.map(async (answer) => (await answer.text()) + JSON.stringify([...answer.headers]))))].join('\n');
	assert.doesNotMatch(seen, /gh[ur]_|the-secret|x-oauth-scopes/);
});

test('the editor may use what was ticked, for some hours', async () => {
	const visit = new Visit();
	await visit.ready();
	const session = (await (await visit.editor('GET', '/session')).json()) as { login: string; grants: { repo: string }[] };
	assert.deepEqual([session.login, session.grants.map(({ repo }) => repo)], ['Me', ['me/songs']]);
	assert.equal((await visit.editor('GET', '/repos/me/songs')).status, 200);
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/secret')), '403 locked');
	visit.now += GRANT_MS + 1;
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs')), '403 locked');
	visit.now += SESSION_MS;
	assert.equal(await codeOf(await visit.editor('GET', '/session')), '401 signedOut');
});

test('a page of somebody else, or the editor itself, cannot tick a repository', async () => {
	const visit = new Visit();
	await visit.ready();
	const { form, answer, text } = await visit.page('/repos?repo=me/secret');
	assert.match(answer.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
	assert.equal(answer.headers.get('access-control-allow-origin'), null);
	// What was asked for is on top, without a tick.
	assert.ok(text.indexOf('me/secret') < text.indexOf('me/songs') && !/me\/secret" checked/.test(text) && /me\/songs" checked/.test(text));
	for (const origin of [EDITOR, 'null', 'https://evil.example.com']) assert.equal((await visit.choose(form, ['me/secret'], origin)).status, 403, origin);
	for (const wrong of ['', 'made-up', visit.cookies.get('__Host-session')!]) assert.equal((await visit.choose(wrong, ['me/secret'])).status, 403);
	const other = new Visit();
	await other.ready();
	assert.equal((await other.choose(form, ['me/secret'])).status, 403);
	assert.equal((await visit.choose(form, ['me/secret', 'not/mine'])).status, 303);
	const { grants } = (await (await visit.editor('GET', '/session')).json()) as { grants: { repo: string }[] };
	assert.deepEqual(grants.map(({ repo }) => repo), ['me/secret']);
});

test('only the editor is answered', async () => {
	const visit = new Visit();
	await visit.ready();
	const wrong: Record<string, string>[] = [{ origin: 'https://evil.example.com' }, { origin: '' }, { 'x-strdltn-git': '' }];
	for (const headers of wrong) assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs', undefined, headers)), '403 refused');
	const ask = await visit.ask('OPTIONS', '/session', { headers: { origin: EDITOR } });
	assert.equal(ask.headers.get('access-control-allow-origin'), EDITOR);
	assert.equal((await visit.ask('OPTIONS', '/session', { headers: { origin: 'https://evil.example.com' } })).headers.get('access-control-allow-origin'), null);
});

test('what is not in the rules stops here', async () => {
	const visit = new Visit();
	const repo = await visit.ready();
	const before = repo.asked.length;
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs/hooks')), '404 refused');
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs/../secret')), '403 locked');
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs/git/ref/heads/..%2f..%2fx')), '404 refused');
	assert.equal(await codeOf(await visit.editor('POST', '/repos/me/songs/git/trees', { tree: [] })), '400 refused');
	assert.equal(await codeOf(await visit.editor('GET', '/user')), '404 refused');
	assert.equal(await codeOf(await visit.editor('POST', '/repos/me/songs/git/trees', { tree: 'x' }, { 'content-length': '9000000' })), '413 refused');
	assert.equal(repo.asked.length, before);
});

test('a token that ended is renewed once the editor asks for it', async () => {
	const visit = new Visit();
	await visit.ready();
	visit.now += 8 * 3_600_000;
	assert.equal(await codeOf(await visit.editor('GET', '/repos/me/songs')), '401 stale');
	assert.equal((await visit.editor('POST', '/refresh')).status, 200);
	assert.equal((await visit.editor('GET', '/repos/me/songs')).status, 200);
	assert.equal(visit.account.asked.at(-1)!.token, 'ghu_2');
});

test('signing out ends the token at GitHub and the cookie', async () => {
	const visit = new Visit();
	await visit.ready();
	assert.deepEqual(await (await visit.editor('POST', '/signout')).json(), { ended: true });
	assert.equal(visit.account.tokens.size, 0);
	assert.equal(visit.cookies.size, 0);
	assert.equal(await codeOf(await visit.editor('GET', '/session')), '401 signedOut');
});

test('a cookie that was changed or sealed with another key is none', async () => {
	const visit = new Visit();
	await visit.ready();
	const good = visit.cookies.get('__Host-session')!;
	visit.cookies.set('__Host-session', `${good.slice(0, 40)}${good[40] === 'A' ? 'B' : 'A'}${good.slice(41)}`);
	assert.equal((await visit.editor('GET', '/session')).status, 401);
	visit.cookies.set('__Host-session', good);
	visit.env = { ...ENV, SESSION_KEY: btoa('z'.repeat(32)) };
	assert.equal((await visit.editor('GET', '/session')).status, 401);
});
