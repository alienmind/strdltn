// The rest of a GitHub for tests: the sign-in with its tokens, and the repositories an app may use. Each repository is a
// FakeGitHub. Nothing of the product uses it.
import { FakeGitHub } from '../shared/git/fakeGitHub.ts';
import { type Fetch, GITHUB, type Place } from './github.ts';

export class FakeAccount {
	readonly repos = new Map<string, FakeGitHub>();
	login = 'Me';
	/** Every request, with the token it came with. */
	readonly asked: { url: string; method: string; token: string; body: string; headers: Headers }[] = [];
	readonly tokens = new Set<string>();
	private refresh = '';
	private made = 0;
	private readonly place: Place;

	constructor(place: Place = GITHUB) {
		this.place = place;
	}

	add(name: string): FakeGitHub {
		const repo = new FakeGitHub();
		this.repos.set(name, repo);
		return repo;
	}

	private newTokens(): Response {
		this.tokens.clear();
		const access = `ghu_${++this.made}`;
		this.tokens.add(access);
		this.refresh = `ghr_${this.made}`;
		return Response.json({ access_token: access, refresh_token: this.refresh, expires_in: 28800, token_type: 'bearer' });
	}

	readonly fetch: Fetch = async (url, init = {}) => {
		const headers = new Headers(init.headers);
		const body = init.body ? await new Response(init.body).text() : '';
		const method = init.method ?? 'GET';
		const token = (headers.get('authorization') ?? '').replace('Bearer ', '');
		this.asked.push({ url, method, token, body, headers });
		if (url === `${this.place.web}/login/oauth/access_token`) {
			const { code, grant_type, refresh_token } = JSON.parse(body) as Record<string, string>;
			if (grant_type === 'refresh_token' ? refresh_token !== this.refresh : code !== 'good') return Response.json({ error: 'bad_verification_code' });
			return this.newTokens();
		}
		const { pathname, search } = new URL(url);
		if (method === 'DELETE' && pathname.startsWith('/applications/')) {
			this.tokens.delete((JSON.parse(body) as { access_token: string }).access_token);
			return new Response(null, { status: 204 });
		}
		if (!this.tokens.has(token)) return Response.json({ message: 'Bad credentials' }, { status: 401 });
		if (pathname === '/user') return Response.json({ id: 7, login: this.login, name: 'My Name' });
		if (pathname === '/user/installations') return Response.json({ installations: [{ id: 1 }] });
		if (pathname === '/user/installations/1/repositories') return Response.json({ repositories: [...this.repos.keys()].map((full_name) => ({ full_name })) });
		const [, name = '', path = ''] = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(pathname) ?? [];
		const repo = this.repos.get(name);
		if (!repo) return Response.json({ message: 'Not Found' }, { status: 404 });
		const answer = await repo.answer(method, path + search, body ? (JSON.parse(body) as Record<string, unknown>) : undefined);
		const about = { status: answer.status, headers: { 'x-oauth-scopes': 'secret', 'x-ratelimit-remaining': '4999' } };
		return answer.bytes ? new Response(answer.bytes.slice(), about) : Response.json(answer.json ?? {}, about);
	};
}
