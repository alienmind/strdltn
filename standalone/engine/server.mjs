// The engine server: serves the engine page (a top-level page, so Chrome gives its AudioWorklet the real-time thread),
// its sample folders, and an HTTP control for a controller (play, stop, state, measure). Loopback only. No
// dependencies, written as a factory so that an extension host can embed it.
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Channel } from './channel.mjs';
import { inside, localPack, sendFile, sendJson } from './files.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
export const DEFAULT_PORT = 8801;
/** The most a POST body may carry: a song is text, a few hundred KB at most. */
const MAX_BODY = 4 * 1024 * 1024;

/** The template's sample folder, served as /samples/template/ and used for its `github:` pack at the same commit. */
export function defaultSampleRoots() {
	return [{ name: 'template', dir: resolve(REPO, 'strdltn-template/samples'), github: { repo: 'alienmind/strdltn-template', path: 'samples' } }];
}

/** At the slowest tempo we expect (60 bpm in 4/4) a bar lasts 4 s; the probe adds a warm-up bar. */
const measureTimeout = (bars) => (bars + 2) * 4000 + 30_000;

/**
 * @param {{ port?: number, sampleRoots?: { name: string, dir: string, github?: { repo: string, path?: string } }[], pageDir?: string, log?: (line: string) => void }} options
 */
export function createEngineServer(options = {}) {
	return new EngineServer(options);
}

export class EngineServer {
	channel = new Channel();
	/** Requests for sample files and packs, so that a controller can see where a pack came from. */
	sampleHits = { ok: 0, missing: [] };
	packs = [];

	constructor(options = {}) {
		this.port = options.port ?? DEFAULT_PORT;
		this.roots = options.sampleRoots ?? defaultSampleRoots();
		this.pageDir = options.pageDir ?? resolve(HERE, 'out');
		this.log = options.log ?? (() => undefined);
		this.url = `http://127.0.0.1:${this.port}/`;
		this.hosts = new Set([`127.0.0.1:${this.port}`, `localhost:${this.port}`]);
		this.routes = this.makeRoutes();
		this.server = createServer((request, response) => {
			this.handle(request, response).catch((error) => {
				this.log(`${request.method} ${request.url}: ${error?.stack ?? error}`);
				if (!response.headersSent) sendJson(response, 500, { error: String(error?.message ?? error) });
				else response.end();
			});
		});
	}

	listen() {
		return new Promise((done, fail) => {
			this.server.once('error', fail);
			this.server.listen(this.port, '127.0.0.1', () => done(this.url));
		});
	}

	close() {
		return new Promise((done) => {
			this.channel.close();
			this.server.closeAllConnections?.();
			this.server.close(() => done());
		});
	}

	// The same calls as the HTTP control, for a host that embeds the server.
	play(code) {
		return this.channel.ask('play', { code }, 60_000);
	}

	stop() {
		return this.channel.ask('stop');
	}

	async state() {
		const channel = this.channel;
		return { ...(await channel.ask('state', {}, 3000)), server: { connected: channel.connected, stateAge: channel.lastStateAt ? Date.now() - channel.lastStateAt : null, samples: this.sampleHits, packs: this.packs } };
	}

	measure(bars) {
		return this.channel.ask('measure', { bars }, measureTimeout(bars));
	}

	makeRoutes() {
		return {
			'GET /events': (request, response) => this.channel.connect(request, response),
			'POST /report': async (request, response) => {
				this.channel.report(await readJson(request));
				sendJson(response, 200, { ok: true });
			},
			'POST /play': (request, response) => answer(response, async () => this.play(await readText(request))),
			'POST /stop': (_request, response) => answer(response, () => this.stop()),
			'GET /state': (_request, response) => answer(response, () => this.state()),
			'POST /measure': (_request, response, url) => answer(response, () => this.measure(Math.max(1, Math.min(1024, Number(url.searchParams.get('bars') ?? 16) || 16)))),
			'GET /pack': async (request, response, url) => {
				const source = url.searchParams.get('source') ?? '';
				const pack = await localPack(source, this.roots, `http://${request.headers.host}`);
				if (this.packs.length < 50) this.packs.push({ source, from: pack ? pack.base : 'not on disk' });
				// Not on disk is an answer, not an error: the page's list of failed files stays for real failures.
				return sendJson(response, 200, pack ?? { onDisk: false });
			},
		};
	}

	async handle(request, response) {
		const url = new URL(request.url ?? '/', 'http://127.0.0.1');
		if (!allowed(request, this.hosts)) return sendJson(response, 403, { error: 'loopback only' });
		const route = this.routes[`${request.method} ${url.pathname}`];
		if (route) return route(request, response, url);
		if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'method not allowed' });
		if (url.pathname.startsWith('/samples/')) return this.sendSample(request, response, url);
		const file = inside(this.pageDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
		return file ? sendFile(request, response, file) : sendJson(response, 404, { error: 'not found' });
	}

	async sendSample(request, response, url) {
		const [, , name = '', ...rest] = url.pathname.split('/');
		const root = this.roots.find((r) => r.name === decodeURIComponent(name));
		const file = root && inside(root.dir, rest.map(decodeURIComponent).join('/'));
		if (!file) return sendJson(response, 404, { error: 'not found' });
		await sendFile(request, response, file);
		if (response.statusCode < 400) this.sampleHits.ok++;
		else if (this.sampleHits.missing.length < 50) this.sampleHits.missing.push(url.pathname);
	}
}

/** Only this machine, through the names of this server: a page of another site gets no answer (DNS rebinding, CSRF). */
function allowed(request, hosts) {
	if (!hosts.has(String(request.headers.host))) return false;
	const origin = request.headers.origin;
	return !origin || hosts.has(origin.replace(/^http:\/\//, ''));
}

async function answer(response, ask) {
	try {
		sendJson(response, 200, await ask());
	} catch (error) {
		sendJson(response, 503, { error: String(error?.message ?? error) });
	}
}

async function readText(request) {
	const chunks = [];
	let size = 0;
	for await (const chunk of request) {
		size += chunk.length;
		if (size > MAX_BODY) throw new Error('body too large');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString('utf8');
}

async function readJson(request) {
	const text = await readText(request);
	try {
		return JSON.parse(text);
	} catch {
		// A report that is not JSON is ignored: the page is ours, this only guards against a stray request.
		return undefined;
	}
}

async function main() {
	const port = Number(process.argv.find((arg) => arg.startsWith('--port='))?.slice('--port='.length)) || DEFAULT_PORT;
	const engine = createEngineServer({ port, log: (line) => console.log(line) });
	console.log(`engine server on ${await engine.listen()}`);
	const quit = () => engine.close().then(() => process.exit(0));
	process.on('SIGINT', quit);
	process.on('SIGTERM', quit);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
