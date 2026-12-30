// The service worker of the web editor: it keeps all files of one version, so the installed app starts without a network.
// A new version is fetched beside the old one and waits until the user takes it (app.ts). The sounds that were heard are
// kept too, apart from the versions: a song plays without a network the sounds it played with one.
import { isOld, keptAs, SOUND_CACHE, stamped } from '../../shared/offlineSounds';

interface Lasting extends Event {
	waitUntil(work: Promise<unknown>): void;
}
interface Asked extends Lasting {
	readonly request: Request;
	respondWith(answer: Promise<Response>): void;
}
interface AppScope {
	addEventListener(type: 'install' | 'activate', listener: (event: Lasting) => void): void;
	addEventListener(type: 'fetch', listener: (event: Asked) => void): void;
	addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
	skipWaiting(): Promise<void>;
	readonly location: Location;
}

/** Written by scripts/web/app.mjs: the version, and every file of it relative to the page. */
declare const __APP__: { version: string; files: string[] };

const scope = globalThis as unknown as AppScope;
const OURS = 'strdltn-app-';
const CACHE = OURS + __APP__.version;
const PAGE = new URL('./', location.href).href;
/** So long a start waits for the server before it goes on with the files it has. */
const START_MS = 3000;
const files = new Set(__APP__.files.map((file) => new URL(file, PAGE).href));

/** Past the browser's own cache, which may still hold a file of the version before. */
async function fetched(address: string): Promise<[string, Response]> {
	const response = await fetch(address, { cache: 'reload' });
	// A server that asks for a sign-in answers with its own page: that must not be kept as one of our files.
	if (!response.ok || response.redirected) throw new Error(`${address}: ${response.status}`);
	return [address, response];
}

async function install(): Promise<void> {
	const all = await Promise.all([PAGE, ...files].map(fetched));
	const cache = await caches.open(CACHE);
	await Promise.all(all.map(([address, response]) => cache.put(address, response)));
}

async function removeOld(): Promise<void> {
	const names = await caches.keys();
	await Promise.all(names.filter((name) => name.startsWith(OURS) && name !== CACHE).map((name) => caches.delete(name)));
}

const kept = async (address: string): Promise<Response | undefined> => (await caches.open(CACHE)).match(address, { ignoreVary: true });

async function file(request: Request, address: string): Promise<Response> {
	return (await kept(address)) ?? fetch(request);
}

/** The page is the kept one, as all its files are. The server is asked first, only to see whether it wants a sign-in. */
async function page(request: Request): Promise<Response> {
	const own = await kept(PAGE);
	if (!own) return fetch(request);
	const answer = await fetch(request, { signal: AbortSignal.timeout(START_MS) }).catch(() => undefined);
	const signIn = answer && (answer.type === 'opaqueredirect' || answer.status === 401 || answer.status === 403);
	return signIn ? answer : own;
}

/** From the network, and kept. */
async function fetchAndKeep(request: Request, address: string): Promise<Response> {
	const answer = await fetch(request);
	if (!answer.ok || answer.type === 'opaque') return answer;
	const cache = await caches.open(SOUND_CACHE);
	// A full disk keeps nothing more: the sound plays all the same.
	await cache.put(address, stamped(answer.clone())).catch(() => undefined);
	return answer;
}

/** A sound: the kept copy at once, and a new one behind it when that is old. A list: a new one, the kept one without a network. */
async function sound(event: Asked, address: string, kind: 'sound' | 'list'): Promise<Response> {
	const own = await (await caches.open(SOUND_CACHE)).match(address, { ignoreVary: true });
	if (!own) return fetchAndKeep(event.request, address);
	if (kind === 'list') return fetchAndKeep(event.request, address).then((answer) => (answer.ok ? answer : own), () => own);
	// Without a network the kept one stays.
	if (isOld(own)) event.waitUntil(fetchAndKeep(event.request, address).catch(() => undefined));
	return own;
}

scope.addEventListener('install', (event) => event.waitUntil(install()));
scope.addEventListener('activate', (event) => event.waitUntil(removeOld()));
scope.addEventListener('message', ({ data }) => data === 'take' && void scope.skipWaiting());
scope.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const { origin, pathname } = new URL(request.url);
	const address = origin + pathname;
	const kind = origin === scope.location.origin || request.headers.has('range') ? undefined : keptAs(request.url);
	if (request.mode === 'navigate' && (address === PAGE || address === `${PAGE}index.html`)) event.respondWith(page(request));
	else if (files.has(address)) event.respondWith(file(request, address));
	else if (kind) event.respondWith(sound(event, address, kind));
});
