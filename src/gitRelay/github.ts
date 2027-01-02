// What the relay itself asks GitHub: the sign-in, the tokens, and which repositories the user gave the app.
import { isRepoName } from '../shared/git/names.ts';
import type { Settings } from './settings.ts';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
/** Where GitHub is. Only a test has another one. */
export interface Place {
	web: string;
	api: string;
}
export const GITHUB: Place = { web: 'https://github.com', api: 'https://api.github.com' };

export interface Tokens {
	access: string;
	accessEnds: number;
	refresh: string;
}

const MAX_PAGES = 5;
type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === 'object' && value !== null ? (value as Json) : {});

export const apiHeaders = (token: string, accept = 'application/vnd.github+json'): Record<string, string> => ({
	authorization: `Bearer ${token}`,
	accept,
	'x-github-api-version': '2022-11-28',
	// GitHub refuses a request without one.
	'user-agent': 'strdltn-git-relay',
});

export class Account {
	private readonly settings: Settings;
	private readonly fetch: Fetch;
	private readonly place: Place;

	constructor(settings: Settings, fetch: Fetch, place: Place) {
		this.settings = settings;
		this.fetch = fetch;
		this.place = place;
	}

	signInAddress(state: string, challenge: string, back: string): string {
		const query = new URLSearchParams({ client_id: this.settings.clientId, redirect_uri: back, state, code_challenge: challenge, code_challenge_method: 'S256' });
		return `${this.place.web}/login/oauth/authorize?${query}`;
	}

	/** Undefined when GitHub does not take the code or the token. */
	async tokens(about: { code: string; code_verifier: string; redirect_uri: string } | { grant_type: 'refresh_token'; refresh_token: string }, now: number): Promise<Tokens | undefined> {
		const { clientId: client_id, clientSecret: client_secret } = this.settings;
		const answer = await this.fetch(`${this.place.web}/login/oauth/access_token`, {
			method: 'POST',
			headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'strdltn-git-relay' },
			body: JSON.stringify({ client_id, client_secret, ...about }),
		});
		if (!answer.ok) throw new Error('GitHub did not answer');
		const { access_token: access, refresh_token: refresh, expires_in: seconds } = object(await answer.json());
		// An app whose tokens never end is set up wrongly: that one is not taken.
		if (typeof access !== 'string' || typeof refresh !== 'string' || typeof seconds !== 'number') return undefined;
		return { access, refresh, accessEnds: now + seconds * 1000 };
	}

	private async ask(path: string, token: string): Promise<Json> {
		const answer = await this.fetch(`${this.place.api}${path}`, { headers: apiHeaders(token) });
		if (!answer.ok) throw new Error('GitHub did not answer');
		return object(await answer.json());
	}

	async user(token: string): Promise<{ id: number; login: string; name: string }> {
		const { id, login, name } = await this.ask('/user', token);
		if (typeof id !== 'number' || typeof login !== 'string') throw new Error('GitHub did not say who it is');
		return { id, login, name: typeof name === 'string' && name ? name : login };
	}

	/** The repositories the user gave the app. */
	async repos(token: string): Promise<string[]> {
		const installations = (await this.ask('/user/installations?per_page=100', token)).installations;
		const found: string[] = [];
		for (const { id } of (Array.isArray(installations) ? installations : []).map(object)) {
			for (let page = 1; page <= MAX_PAGES; page++) {
				const { repositories } = await this.ask(`/user/installations/${Number(id)}/repositories?per_page=100&page=${page}`, token);
				const names = (Array.isArray(repositories) ? repositories : []).map((one) => object(one).full_name);
				found.push(...names.filter(isRepoName));
				if (names.length < 100) break;
			}
		}
		return [...new Set(found)];
	}

	/** Ends a token at GitHub. */
	async revoke(token: string): Promise<boolean> {
		const { clientId, clientSecret } = this.settings;
		const answer = await this.fetch(`${this.place.api}/applications/${encodeURIComponent(clientId)}/token`, {
			method: 'DELETE',
			headers: { ...apiHeaders(''), authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`, 'content-type': 'application/json' },
			body: JSON.stringify({ access_token: token }),
		});
		// 422: it has ended already.
		return answer.ok || answer.status === 422;
	}
}
