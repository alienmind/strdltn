// What whoever runs the relay sets. Without all of it the relay says that it is not there, and the editor hides the feature.

/** The variables and the secrets of the Worker, by their names. */
export interface Env {
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;
	/** The name of the GitHub App in its address. */
	GITHUB_APP?: string;
	/** 32 random bytes as base64. */
	SESSION_KEY?: string;
	/** The addresses of the editors that may use it, with a comma between them. */
	EDITORS?: string;
	/** The names at GitHub of who may sign in, with a comma between them, or `*` for everybody. */
	USERS?: string;
}

export interface Settings {
	clientId: string;
	clientSecret: string;
	app: string;
	sessionKey: string;
	editors: readonly string[];
	users: readonly string[];
}

const listOf = (text = ''): string[] => text.split(',').map((one) => one.trim()).filter(Boolean);

/** An address alone, without a path: what a browser sends as the origin. */
function isOrigin(text: string): boolean {
	return URL.canParse(text) && new URL(text).origin === text && /^https:|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(text);
}

export function settingsOf(env: Env): Settings | undefined {
	const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, GITHUB_APP: app, SESSION_KEY: sessionKey } = env;
	const [editors, users] = [listOf(env.EDITORS), listOf(env.USERS).map((user) => user.toLowerCase())];
	if (!clientId || !clientSecret || !app || !sessionKey || !editors.length || !editors.every(isOrigin) || !users.length) return undefined;
	return { clientId, clientSecret, app, sessionKey, editors, users };
}

export const mayUseRelay = ({ users }: Settings, login: string): boolean => users.includes('*') || users.includes(login.toLowerCase());
