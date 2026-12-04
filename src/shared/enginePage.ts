// The pure rules of the engine page (src/engine/) and its server (src/extension/engineServer.ts): where the song's
// sound runs, which request the server answers, and the addresses of the files it serves.

/** `strdltn.experimental.engineHost`: the song's own webview, or a page of VS Code's integrated browser. */
export type EngineHostSetting = 'webview' | 'browser';

/** The command of VS Code's integrated browser (1.109 and later on desktop). */
export const BROWSER_OPEN_COMMAND = 'workbench.action.browser.open';

/** The title of the engine page: the label of its tab, which is the only way the extension finds that tab. */
export const ENGINE_PAGE_TITLE = 'strdltn engine';

export interface HostFacts {
	setting: unknown;
	/** VS Code has the integrated browser's open command. */
	hasBrowser: boolean;
	/** VS Code for the Web: there is no integrated browser, and no loopback server of ours either. */
	web: boolean;
	/** A remote window (SSH, a container, Codespaces): the extension host's 127.0.0.1 is not the desktop's. */
	remote: boolean;
	/** The browser's command ran but no page connected, or it threw: what happened. Then this window uses the webviews. */
	failed?: string;
}

/**
 * The first desktop VS Code with the integrated browser's open command, by the release notes of 1.109 (January 2026).
 * Read, not tried on a build: the oldest build tried is 1.149.
 */
export const BROWSER_SINCE = '1.109';

/** Why the songs sound in their editors although `strdltn.experimental.engineHost` asks for the browser. */
export type NoBrowser = 'web' | 'remote' | 'old' | 'failed';

/** Where the songs sound, and why not in the browser when that was asked for and cannot be. */
export function engineHost(facts: HostFacts): { host: EngineHostSetting; why?: string; reason?: NoBrowser } {
	if (facts.setting !== 'browser') return { host: 'webview' };
	if (facts.web) return { host: 'webview', reason: 'web', why: 'VS Code for the Web has no integrated browser' };
	if (facts.remote) return { host: 'webview', reason: 'remote', why: 'a remote window cannot reach the engine server on 127.0.0.1 (not built yet)' };
	if (!facts.hasBrowser) return { host: 'webview', reason: 'old', why: `this VS Code has no integrated browser (${BROWSER_OPEN_COMMAND})` };
	if (facts.failed) return { host: 'webview', reason: 'failed', why: `the integrated browser did not open the engine page: ${facts.failed}` };
	return { host: 'browser' };
}

/** True when version `a` (`1.138.0`, `1.149.0-insider`) is `b` (`1.109`) or later. */
export function atLeast(a: string, b: string): boolean {
	const parts = (v: string) => v.split(/[.-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0);
	const [x, y] = [parts(a), parts(b)];
	for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
	return true;
}

/**
 * The notification of a window where the browser was asked for and cannot be: which case, and where the song plays.
 * Whether a build has the browser is decided by its command alone, never by its name or version: a Code - OSS build
 * of a version that came with the browser may be built without it. The version only chooses the advice.
 */
export function noBrowserNotice(reason: NoBrowser, version: string, app = 'VS Code', detail = ''): string {
	const missing = atLeast(version, BROWSER_SINCE) ? `${app} ${version} has no integrated browser (the command ${BROWSER_OPEN_COMMAND} is missing: a build without it, or turned off)` : `${app} ${version} has no integrated browser (it came with ${BROWSER_SINCE}; update VS Code to use it)`;
	const cause = {
		web: 'VS Code for the Web has no integrated browser',
		remote: 'in a remote window the integrated browser cannot reach the engine of this extension',
		old: missing,
		failed: `the integrated browser did not open the engine page${detail ? ` (${detail})` : ''}`,
	}[reason];
	return `strdltn.experimental.engineHost is "browser", but ${cause}. Songs play in their editors instead.`;
}

/** True when `a` and `b` are the same string, compared in time that does not depend on where they differ. */
export function sameSecret(a: string, b: string): boolean {
	let differ = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) differ |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	return differ === 0;
}

/**
 * Whether a request may be answered: it names this server by its loopback address (a page of another site that a DNS
 * name points at 127.0.0.1 sends its own name), and a browser's `Origin`, when there is one, is this server too.
 */
export function loopbackRequest(port: number, host: string | undefined, origin: string | undefined): boolean {
	const names = [`127.0.0.1:${port}`, `localhost:${port}`];
	if (!host || !names.includes(host)) return false;
	return !origin || names.some((name) => origin === `http://${name}`);
}

/**
 * The path of a request below the session's token: `/<token>/engine.js` is `engine.js`. Undefined when the token is
 * missing or wrong, so that a request that does not know it gets nothing, not even the page.
 */
export function pathBelowToken(pathname: string, token: string): string | undefined {
	const match = /^\/([^/]+)(\/.*)?$/.exec(pathname);
	if (!match?.[1] || !sameSecret(match[1], token)) return undefined;
	return (match[2] ?? '/').slice(1);
}

/** Audio, sample maps and firmwares (`.wasm`, a package `.zip`, an FM-1 `.fwsc`): the only files of a workspace the server sends. */
const SERVED = /\.(wav|mp3|ogg|flac|m4a|aac|aif|aiff|json|wasm|zip|fwsc)$/i;

/** The address of a workspace file for the page: root `root` of the server, at `segments` below it. */
export function fileAddress(base: string, root: number, segments: string[]): string {
	return `${base}files/${root}/${segments.map(encodeURIComponent).join('/')}`;
}

/**
 * The root and the path segments of `files/<root>/<path>`, undefined for anything else: a segment that climbs (`..`),
 * a separator hidden in one, an empty one, or a file of a type the page does not load.
 */
export function readFilePath(path: string): { root: number; segments: string[] } | undefined {
	const [head, rootText, ...rest] = path.split('/');
	if (head !== 'files' || !rootText || !/^\d+$/.test(rootText) || !rest.length) return undefined;
	let segments: string[];
	try {
		segments = rest.map(decodeURIComponent);
	} catch {
		// A malformed escape is not a file name.
		return undefined;
	}
	const bad = (segment: string) => !segment || segment === '.' || segment === '..' || /[\\/:\0]/.test(segment);
	if (segments.some(bad) || !SERVED.test(segments.at(-1) ?? '')) return undefined;
	return { root: Number(rootText), segments };
}

/**
 * The relative path of `file` below `root`, both URI paths with `/`, or undefined when it is not below it. A Windows
 * drive letter counts in either case: VS Code keeps the case a path came with (`/C:/`) and lowers it in `fsPath`.
 */
export function relativeBelow(root: string, file: string): string[] | undefined {
	const drive = (path: string) => path.replace(/^\/([A-Za-z]):/, (_match, letter: string) => `/${letter.toLowerCase()}:`);
	const parent = `${drive(root).replace(/\/+$/, '')}/`;
	const path = drive(file);
	if (!path.startsWith(parent)) return undefined;
	const segments = path.slice(parent.length).split('/');
	return segments.every((segment) => segment && segment !== '..' && segment !== '.') ? segments : undefined;
}

/**
 * The page's address query: `STRDLTN_ENGINE_QUERY` for a measurement (`lead=0.2`, `visuals=0`; letters, digits, `=`,
 * `&`, `.` only), then the output buffer of `strdltn.engine.latency`. The page reads the first `latency`, so a
 * measurement's own wins.
 */
export function pageQuery(measurement: string | undefined, latency: string): string {
	const own = measurement && /^[a-z0-9=&.]+$/i.test(measurement) ? `${measurement}&` : '';
	return `?${own}latency=${encodeURIComponent(latency)}`;
}
