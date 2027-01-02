// The editor's end of the line to the relay (src/gitRelay/): who is signed in, and the requests about a repository. What goes
// wrong becomes a GitError with the words for the user.
import type { Line } from './github.ts';
import { isRepoName } from './names.ts';
import { GitError } from './state.ts';

/** Who is signed in, and what the user opened for the editor. */
export interface SignedIn {
	login: string;
	grants: { repo: string; until: number }[];
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Wait = (ms: number) => Promise<void>;
const sleep: Wait = (ms) => new Promise((done) => setTimeout(done, ms));

const ASK_MS = 60_000;
/** A sound of some megabytes over a slow network. */
const FILE_MS = 600_000;
const TRIES = 3;
/** GitHub asks for a pause of up to a minute when many things are made. A longer one is for the user to know. */
const MAX_PAUSE_S = 90;

interface Refused {
	code: string;
	message: string;
}
async function refusedOf(answer: Response): Promise<Refused> {
	const about: unknown = await answer.json().catch(() => undefined);
	const { code, message } = (typeof about === 'object' && about !== null ? about : {}) as Partial<Record<keyof Refused, unknown>>;
	return { code: typeof code === 'string' ? code : '', message: typeof message === 'string' ? message : '' };
}

/** The pause GitHub asks for, in seconds, or undefined when it is about something else. */
function pauseOf(answer: Response, message: string): number | undefined {
	if (answer.status !== 403 && answer.status !== 429) return undefined;
	const after = Number(answer.headers.get('retry-after'));
	if (after > 0) return after;
	if (answer.headers.get('x-ratelimit-remaining') === '0') return Math.max(1, Number(answer.headers.get('x-ratelimit-reset')) - Date.now() / 1000);
	return /rate limit/i.test(message) ? 60 : undefined;
}

function troubleOf(status: number, { code, message }: Refused): GitError {
	if (code === 'locked') return new GitError('locked', message);
	if (status === 401) return new GitError('signedOut', 'Sign in with GitHub first.');
	// 409: a repository without a commit has no branch either.
	if (status === 404 || status === 409) return new GitError('missing', 'GitHub does not have this, or you may not see it.');
	if (code !== 'github') return new GitError('refused', message || 'The server refused this.');
	if (status === 422) return new GitError('blocked', message);
	if (status >= 500) return new GitError('busy', 'GitHub did not answer. Try again in a moment.');
	return new GitError('refused', `GitHub does not allow this${message ? `: ${message}` : '.'}`);
}

export class Relay {
	readonly address: string;
	private readonly fetch: Fetch;
	private readonly wait: Wait;
	private renewing: Promise<void> | undefined;

	constructor(address: string, fetch: Fetch = (url, init) => globalThis.fetch(url, init), wait: Wait = sleep) {
		this.address = address;
		this.fetch = fetch;
		this.wait = wait;
	}

	private async send(method: string, path: string, { body, accept = ASK_MS }: { body?: string; accept?: number } = {}): Promise<Response> {
		try {
			return await this.fetch(`${this.address}${path}`, {
				method,
				credentials: 'include',
				cache: 'no-store',
				redirect: 'error',
				headers: { 'x-strdltn-git': '1', ...(body ? { 'content-type': 'application/json' } : {}) },
				signal: AbortSignal.timeout(accept),
				...(body ? { body } : {}),
			});
		} catch {
			// `fetch` says the same of every network that fails.
			throw new GitError('offline', 'GitHub cannot be reached right now.');
		}
	}

	/** Two requests at once would use the same refresh token, and GitHub takes each only once. */
	private renew(): Promise<void> {
		this.renewing ??= this.send('POST', '/refresh')
			.then(async (answer) => {
				if (!answer.ok) throw troubleOf(answer.status, await refusedOf(answer));
			})
			.finally(() => (this.renewing = undefined));
		return this.renewing;
	}

	private async ask(method: string, path: string, options: { body?: string; accept?: number } = {}): Promise<Response> {
		for (let tried = 1, renewed = false; ; tried++) {
			const answer = await this.send(method, path, options);
			if (answer.ok) return answer;
			const refused = await refusedOf(answer);
			if (refused.code === 'stale' && !renewed) {
				renewed = true;
				await this.renew();
				continue;
			}
			const pause = pauseOf(answer, refused.message);
			if (pause === undefined || refused.code !== 'github') throw troubleOf(answer.status, refused);
			if (tried >= TRIES || pause > MAX_PAUSE_S) throw new GitError('busy', `GitHub takes no more requests for ${Math.ceil(pause / 60)} minutes.`);
			await this.wait(pause * 1000);
		}
	}

	/** Whether a relay is there and has its settings. */
	async there(): Promise<boolean> {
		const answer: unknown = await (await this.send('GET', '/status')).json().catch(() => undefined);
		return typeof answer === 'object' && answer !== null && (answer as { git?: unknown }).git === true;
	}

	/** Undefined when nobody is signed in. */
	async session(): Promise<SignedIn | undefined> {
		try {
			const { login, grants } = (await (await this.ask('GET', '/session')).json()) as Partial<Record<keyof SignedIn, unknown>>;
			if (typeof login !== 'string' || !Array.isArray(grants)) throw new GitError('refused', 'The server gave an answer that is not understood.');
			return { login, grants: grants.filter((one): one is SignedIn['grants'][number] => isRepoName(one?.repo) && typeof one.until === 'number') };
		} catch (error) {
			if (error instanceof GitError && error.trouble === 'signedOut') return undefined;
			throw error;
		}
	}

	/** False when GitHub did not end the token: the user can do it there. */
	async signOut(): Promise<boolean> {
		return ((await (await this.ask('POST', '/signout')).json()) as { ended?: unknown }).ended === true;
	}

	/** Where the user signs in and says which repositories the editor may use. Comes back to `back`. */
	pageAddress(back: string, repo = ''): string {
		return `${this.address}/repos?${new URLSearchParams({ back, ...(repo ? { repo } : {}) })}`;
	}

	line(repo: string): Line {
		const at = (path: string) => `/repos/${repo}${path ? `/${path}` : ''}`;
		return {
			json: async (method, path, body) => (await this.ask(method, at(path), { ...(body ? { body: JSON.stringify(body) } : {}), accept: path === 'git/blobs' ? FILE_MS : ASK_MS })).json(),
			bytes: async (path) => {
				const answer = await this.ask('GET', at(path), { accept: FILE_MS });
				return new Uint8Array(await answer.arrayBuffer().catch(() => {
					throw new GitError('offline', 'The network went while a file came.');
				}));
			},
		};
	}
}
