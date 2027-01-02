// The way from the web editor to GitHub: a server on an address of its own, next to the editor's. It signs the user in, keeps
// the tokens in a sealed cookie that the page cannot read, and adds them to the few requests of rules.ts. It writes no log.
//
// A song is JavaScript and runs in the editor, so a request of the editor may be one of a song. What holds for both: only the
// repositories the user ticked on the relay's own page, for some hours, and nothing that removes or overwrites a commit.
import { isRepoName } from '../shared/git/names.ts';
import { Account, apiHeaders, type Fetch, GITHUB, type Place } from './github.ts';
import { choicePage, notice } from './page.ts';
import { allowed } from './rules.ts';
import { randomText, Seal, sha256Text } from './seal.ts';
import { cookieOf, GRANT_MS, isStale, MAX_GRANTS, mayUse, noSession, openGrants, readSession, type Session, SESSION_MS, sessionCookie, setCookie } from './session.ts';
import { type Env, mayUseRelay, type Settings, settingsOf } from './settings.ts';

/** What the editor adds to every request. A form of another page cannot. */
export const MARK = 'x-strdltn-git';
const SIGN_IN = '__Host-sign-in';
const SIGN_IN_MS = 600_000;
const MAX_JSON = 2_000_000;
const MAX_BLOB = 99_000_000;
/** What the editor may see of GitHub's headers. */
const KEPT = ['retry-after', 'x-ratelimit-remaining', 'x-ratelimit-reset'];

interface SignIn {
	state: string;
	verifier: string;
	back: string;
	repo: string;
	ends: number;
}
interface Form {
	session: string;
	back: string;
	ends: number;
}

export interface Around {
	fetch?: Fetch;
	place?: Place;
	now?: () => number;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
/** `code`: one of the words the editor knows. */
const no = (status: number, code: string, message: string): Response => json(status, { code, message });

const goTo = (address: string, cookies: string[] = []): Response => {
	const headers = new Headers({ location: address, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
	for (const cookie of cookies) headers.append('set-cookie', cookie);
	return new Response(null, { status: 303, headers });
};

function withCookie(answer: Response, cookie: string): Response {
	const copy = new Response(answer.body, answer);
	copy.headers.append('set-cookie', cookie);
	return copy;
}

class Relay {
	private readonly settings: Settings;
	private readonly seal: Seal;
	private readonly account: Account;
	private readonly fetch: Fetch;
	private readonly place: Place;
	private readonly now: () => number;

	constructor(settings: Settings, { fetch = (url, init) => globalThis.fetch(url, init), place = GITHUB, now = Date.now }: Around) {
		this.settings = settings;
		this.seal = new Seal(settings.sessionKey);
		this.account = new Account(settings, fetch, place);
		this.fetch = fetch;
		this.place = place;
		this.now = now;
	}

	async answer(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const route = `${request.method} ${url.pathname}`;
		if (route === 'GET /signin') return this.signIn(url);
		if (route === 'GET /callback') return this.signedIn(request, url);
		if (route === 'GET /repos') return this.choose(request, url);
		if (route === 'POST /repos') return this.chosen(request, url);
		return this.forEditor(request, url);
	}

	// ---- pages the user goes to

	private editorOf(asked: string | null): string {
		return this.settings.editors.find((editor) => editor === asked) ?? this.settings.editors[0]!;
	}

	private async signIn(url: URL): Promise<Response> {
		const [state, verifier] = [randomText(), randomText()];
		const repo = url.searchParams.get('repo') ?? '';
		const about: SignIn = { state, verifier, back: this.editorOf(url.searchParams.get('back')), repo: isRepoName(repo) ? repo : '', ends: this.now() + SIGN_IN_MS };
		return goTo(this.account.signInAddress(state, await sha256Text(verifier), `${url.origin}/callback`), [setCookie(SIGN_IN, await this.seal.close('signIn', about), SIGN_IN_MS / 1000)]);
	}

	private async signedIn(request: Request, url: URL): Promise<Response> {
		const about = (await this.seal.open('signIn', cookieOf(request, SIGN_IN))) as SignIn | undefined;
		const code = url.searchParams.get('code');
		if (!about || about.ends < this.now() || !code || url.searchParams.get('state') !== about.state) {
			return notice('Not signed in', 'The sign-in was not finished, or it took too long. Go back to the editor and try again.', 400);
		}
		const tokens = await this.account.tokens({ code, code_verifier: about.verifier, redirect_uri: `${url.origin}/callback` }, this.now());
		if (!tokens) return notice('Not signed in', 'GitHub did not take the sign-in. Go back to the editor and try again.', 400);
		const user = await this.account.user(tokens.access);
		if (!mayUseRelay(this.settings, user.login)) {
			await this.account.revoke(tokens.access);
			return notice('Not open yet', 'Git on the web page is not open to everybody yet.', 403);
		}
		const session: Session = { id: randomText(16), user, ...tokens, ends: this.now() + SESSION_MS, grants: [] };
		const query = new URLSearchParams({ back: about.back, ...(about.repo ? { repo: about.repo } : {}) });
		return goTo(`/repos?${query}`, [setCookie(SIGN_IN, '', 0), await sessionCookie(session, this.seal, this.now())]);
	}

	private async choose(request: Request, url: URL): Promise<Response> {
		const back = this.editorOf(url.searchParams.get('back'));
		const wanted = url.searchParams.get('repo') ?? '';
		const found = await readSession(request, this.seal, this.now());
		const session = found && (await this.fresh(found));
		if (!session || !mayUseRelay(this.settings, session.user.login)) return goTo(`/signin?${new URLSearchParams({ back, repo: wanted })}`);
		const form: Form = { session: session.id, back, ends: this.now() + SIGN_IN_MS };
		const page = choicePage({
			login: session.user.login,
			back,
			repos: await this.account.repos(session.access),
			open: openGrants(session, this.now()).map(({ repo }) => repo),
			wanted,
			form: await this.seal.close('form', form),
			more: `${this.place.web}/apps/${encodeURIComponent(this.settings.app)}/installations/new`,
		});
		return withCookie(page, await sessionCookie(session, this.seal, this.now()));
	}

	/** The yes of the user. It counts only from our own page: by its origin, and by the form that was made for this session. */
	private async chosen(request: Request, url: URL): Promise<Response> {
		if (request.headers.get('origin') !== url.origin) return notice('Not changed', 'This did not come from this page.', 403);
		const session = await readSession(request, this.seal, this.now());
		const data = await request.formData();
		const form = (await this.seal.open('form', String(data.get('form') ?? ''))) as Form | undefined;
		if (!session || isStale(session, this.now()) || !form || form.session !== session.id || form.ends < this.now()) return notice('Not changed', 'This page was open for too long. Go back to the editor and try again.', 403);
		const asked = new Set(data.getAll('repo').map(String));
		const repos = (await this.account.repos(session.access)).filter((repo) => asked.has(repo)).slice(0, MAX_GRANTS);
		const until = this.now() + GRANT_MS;
		const next: Session = { ...session, grants: repos.map((repo) => ({ repo, until })) };
		return goTo(`${form.back}/#git`, [await sessionCookie(next, this.seal, this.now())]);
	}

	/** The session with a token that still holds, or undefined when GitHub gives no new one. */
	private async fresh(session: Session): Promise<Session | undefined> {
		if (!isStale(session, this.now())) return session;
		const tokens = await this.account.tokens({ grant_type: 'refresh_token', refresh_token: session.refresh }, this.now());
		return tokens && { ...session, ...tokens };
	}

	// ---- what the editor asks

	private async forEditor(request: Request, url: URL): Promise<Response> {
		const origin = request.headers.get('origin') ?? '';
		if (!this.settings.editors.includes(origin)) return no(403, 'refused', 'Only the editor may ask this.');
		const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-expose-headers': KEPT.join(), vary: 'Origin' };
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET, POST, PATCH', 'access-control-allow-headers': `content-type, ${MARK}`, 'access-control-max-age': '7200' } });
		const given = request.headers.get(MARK) === '1' ? await this.editorAnswer(request, url) : no(403, 'refused', 'Only the editor may ask this.');
		// A copy, whose headers can be changed.
		const answer = new Response(given.body, given);
		for (const [name, value] of Object.entries(cors)) answer.headers.set(name, value);
		return answer;
	}

	private async editorAnswer(request: Request, url: URL): Promise<Response> {
		const route = `${request.method} ${url.pathname}`;
		if (route === 'GET /status') return json(200, { git: true });
		const session = await readSession(request, this.seal, this.now());
		if (route === 'POST /signout') return this.signOut(session);
		if (!session || !mayUseRelay(this.settings, session.user.login)) return no(401, 'signedOut', 'Sign in with GitHub first.');
		if (route === 'GET /session') return this.about(session);
		if (route === 'POST /refresh') return this.refresh(session);
		const [, repo = '', , path = ''] = /^\/repos\/([^/]+\/[^/]+)(\/(.*))?$/.exec(url.pathname) ?? [];
		if (!isRepoName(repo)) return no(404, 'refused', 'The relay does not pass this on.');
		if (!mayUse(session, repo, this.now())) return no(403, 'locked', `${repo} is not open for the editor right now.`);
		if (isStale(session, this.now())) return no(401, 'stale', 'The token has ended.');
		return this.passOn(request, url, session, repo, path);
	}

	private about(session: Session): Response {
		const { user } = session;
		return json(200, { login: user.login, grants: openGrants(session, this.now()) });
	}

	private async refresh(session: Session): Promise<Response> {
		const fresh = await this.fresh(session);
		if (!fresh) return withCookie(no(401, 'signedOut', 'The sign-in has ended.'), noSession());
		return withCookie(this.about(fresh), await sessionCookie(fresh, this.seal, this.now()));
	}

	private async signOut(session: Session | undefined): Promise<Response> {
		// The cookie goes in any case. A token GitHub did not end is said: the user can end it there.
		const ended = !session || (await this.endToken(session).catch(() => false));
		return withCookie(json(200, { ended }), noSession());
	}

	private async endToken(session: Session): Promise<boolean> {
		const fresh = await this.fresh(session);
		return !fresh || this.account.revoke(fresh.access);
	}

	private async passOn(request: Request, url: URL, { access, user }: Session, repo: string, path: string): Promise<Response> {
		const author = { name: user.name, email: `${user.id}+${user.login}@users.noreply.github.com` };
		const rule = allowed(request.method, path, url.searchParams, author);
		if (!rule) return no(404, 'refused', 'The relay does not pass this on.');
		const length = Number(request.headers.get('content-length') ?? 0);
		// A browser always says how long a body is.
		if (request.method !== 'GET' && !length) return no(411, 'refused', 'The relay does not pass this on.');
		if (length > (rule.file ? MAX_BLOB : MAX_JSON)) return no(413, 'refused', 'This is too large.');
		const init: RequestInit & { duplex?: 'half' } = { method: request.method, headers: apiHeaders(access, rule.raw ? 'application/vnd.github.raw+json' : undefined), redirect: 'manual' };
		if (rule.file) Object.assign(init, { body: request.body, duplex: 'half' });
		else if (rule.body) {
			const body = rule.body(await request.json().catch(() => undefined));
			if (body === undefined) return no(400, 'refused', 'The relay does not pass this on.');
			init.body = JSON.stringify(body);
		}
		return this.fromGitHub(await this.fetch(`${this.place.api}/repos/${repo}${rule.path}`, init), !!rule.raw);
	}

	/** GitHub's answer without its headers, which say things about the token. */
	private async fromGitHub(answer: Response, raw: boolean): Promise<Response> {
		const headers: Record<string, string> = { 'content-type': raw ? 'application/octet-stream' : 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
		for (const name of KEPT) {
			const value = answer.headers.get(name);
			if (value) headers[name] = value;
		}
		if (answer.ok) return new Response(answer.body, { status: answer.status, headers });
		if (answer.status >= 300 && answer.status < 400) return no(404, 'github', 'The repository has another name now. Clone it again.');
		const about = (await answer.json().catch(() => ({}))) as { message?: unknown } | null;
		return json(answer.status, { code: 'github', message: typeof about?.message === 'string' ? about.message.slice(0, 500) : '' }, headers);
	}
}

/** Answers one request. Without its settings the relay is not there. */
export async function relay(request: Request, env: Env, around: Around = {}): Promise<Response> {
	const settings = settingsOf(env);
	if (!settings) return no(404, 'refused', 'Nothing here.');
	try {
		return await new Relay(settings, around).answer(request);
	} catch {
		// Not logged, as it may name a repository or hold a token.
		return no(502, 'github', 'GitHub did not answer. Try again.');
	}
}
