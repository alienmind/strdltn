// The engine server: serves the engine page (src/engine/, built to dist/engine.js), the workspace's sample files, and
// the control channel to the page, on 127.0.0.1 and a port of its own. Every request names the session's token as the
// first segment of its path (`/<token>/engine.js`), so another page of this machine, or another VS Code window, can
// neither drive the engine nor read the workspace through it. The host class is src/extension/enginePage.ts.
//
// POST play, stop, measure and GET state are the same calls for a tool outside VS Code (the gauge in
// standalone/engine/). No `vscode` import and only erasable TypeScript: Node runs this file as it is.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { type EngineCommandBody, type EngineState, type PageQuestion, readQuestion } from '../shared/engineControl.ts';
import { ENGINE_PAGE_TITLE, loopbackRequest, pathBelowToken, readFilePath } from '../shared/enginePage.ts';
import { MAX_PART_BYTES, readTakeInfo, readTakePart, TakeAssembly } from '../shared/takeAssembly.ts';
import { EngineChannel } from './engineChannel.ts';
import { readBody, readJson, readRaw, sendFile, sendJson, sendText } from './engineFiles.ts';
import type { EvalTiming } from '../shared/quantize.ts';

/** The most a POST body may carry: a song is text, a few hundred KB at most. */
const MAX_BODY = 4 * 1024 * 1024;
/** The files of the page in `pageDir`, with the firmwares' worklets. Nothing else of the extension is served. */
const PAGE_FILES = new Set(['engine.js', 'engine.js.map', 'engine.css', 'engine.css.map', 'vibe-worklet.js', 'fm1-worklet.js', 'recorder-worklet.js', 'clap-worklet.js']);
/** A firmware's screen is 480 x 320 RGB565: 307200 bytes. */
const MAX_FRAME = 512 * 1024;
/** At the slowest tempo we expect (30 bpm in 4/4) a bar lasts 8 s; the probe adds a warm-up bar. */
const measureTimeout = (bars: number) => (bars + 2) * 8000 + 15_000;

export interface EngineServerOptions {
	/** The port to listen on; 0 or a port in use takes a free one. */
	port: number;
	/** The session's secret, the first segment of every path. Letters and digits. */
	token: string;
	/** The folder of the page's bundle: the extension's dist/. */
	pageDir: string;
	/** The folders the page may load files from, as `files/<index>/...`: the workspace folders. */
	roots: () => readonly string[];
	/** Answers a question of the page; without it the page hears "not cached". */
	ask?: (question: PageQuestion) => Promise<unknown>;
	/** A file outside the workspace the host lets the page load as `extra/<name>` (fm1-emu's wasm in global storage). */
	extra?: (name: string) => string | undefined;
	log?: (line: string) => void;
}

type Route = (request: IncomingMessage, response: ServerResponse, url: URL) => Promise<void> | void;

export class EngineServer {
	readonly channel = new EngineChannel();
	private readonly takes = new TakeAssembly();
	private readonly options: EngineServerOptions;
	private readonly server: Server;
	private readonly routes: Record<string, Route>;
	private bound = 0;
	/** Workspace files sent, and the paths asked for that were not there: where the page's samples came from. */
	readonly files = { sent: 0, missing: [] as string[] };

	constructor(options: EngineServerOptions) {
		this.options = options;
		this.routes = this.makeRoutes();
		this.server = createServer((request, response) => {
			this.handle(request, response).catch((error: unknown) => {
				this.log(`${request.method} ${request.url?.replace(options.token, '<token>')}: ${String((error as Error)?.stack ?? error)}`);
				if (!response.headersSent) sendJson(response, 500, { error: String((error as Error)?.message ?? error) });
				else response.end();
			});
		});
	}

	/** Listens and resolves with the page's address. A port in use gives way to a free one. */
	async listen(): Promise<string> {
		try {
			this.bound = await this.listenOn(this.options.port);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' || !this.options.port) throw error;
			this.bound = await this.listenOn(0);
		}
		return this.url;
	}

	get port(): number {
		return this.bound;
	}

	/** The page's address: `http://127.0.0.1:<port>/<token>/`. */
	get url(): string {
		return `http://127.0.0.1:${this.bound}/${this.options.token}/`;
	}

	close(): Promise<void> {
		this.channel.close();
		this.server.closeAllConnections();
		return new Promise((resolve) => this.server.close(() => resolve()));
	}

	send(command: EngineCommandBody, timeoutMs?: number): Promise<unknown> {
		return this.channel.ask(command, timeoutMs);
	}

	play(code: string, at?: EvalTiming): Promise<unknown> {
		return this.send({ type: 'play', code, ...(at === 'now' ? { at } : {}) }, 60_000);
	}

	stop(): Promise<unknown> {
		return this.send({ type: 'stop' });
	}

	async state(): Promise<(EngineState & { server: { connected: boolean } }) | { server: { connected: boolean } }> {
		const state = (await this.send({ type: 'state' }, 3000)) as EngineState | undefined;
		return { ...(state ?? {}), server: { connected: this.channel.connected } };
	}

	measure(bars: number): Promise<unknown> {
		return this.send({ type: 'measure', bars }, measureTimeout(bars));
	}

	private listenOn(port: number): Promise<number> {
		return new Promise((resolve, reject) => {
			const failed = (error: Error) => reject(error);
			this.server.once('error', failed);
			this.server.listen(port, '127.0.0.1', () => {
				this.server.off('error', failed);
				const address = this.server.address();
				resolve(typeof address === 'object' && address ? address.port : port);
			});
		});
	}

	private log(line: string): void {
		this.options.log?.(line);
	}

	private makeRoutes(): Record<string, Route> {
		return {
			'GET ': (_request, response) => sendText(response, 'text/html; charset=utf-8', PAGE_HTML),
			'GET events': (request, response) => this.channel.connect(response, (listener) => request.on('close', listener)),
			'POST report': async (request, response) => sendJson(response, this.channel.report(await readJson(request, MAX_BODY)) ? 200 : 400, {}),
			'POST ask': async (request, response) => {
				const question = readQuestion(await readJson(request, MAX_BODY));
				if (!question) return sendJson(response, 400, { error: 'not a question' });
				sendJson(response, 200, (await this.options.ask?.(question)) ?? {});
			},
			// A firmware's screen: the pixels as the body, not JSON, up to 30 a second while a panel shows it.
			'POST frame': async (request, response, url) => {
				const key = url.searchParams.get('key');
				const values = (url.searchParams.get('values') ?? '').split(',').filter(Boolean).map(Number);
				if (!key || values.some((value) => !Number.isFinite(value))) return sendJson(response, 400, { error: 'not a frame' });
				const px = new Uint8Array(await readRaw(request, MAX_FRAME));
				this.channel.post({ type: 'frame', key, px, values });
				sendJson(response, 200, {});
			},
			// A take of Record or Render: its samples as raw bodies in order, then the POST that says what the file is.
			'POST take': async (request, response, url) => {
				const info = readTakeInfo(url.searchParams);
				if (info) {
					this.channel.take(info.take, this.takes.finish(info.take, info));
					return sendJson(response, 200, {});
				}
				const part = readTakePart(url.searchParams);
				if (!part) return sendJson(response, 400, { error: 'not a take' });
				const why = this.takes.add(part.take, part.part, new Uint8Array(await readRaw(request, MAX_PART_BYTES)));
				sendJson(response, why ? 400 : 200, why ? { error: why } : {});
			},
			'POST play': async (request, response) => answer(response, this.play(await readBody(request, MAX_BODY))),
			'POST stop': (_request, response) => answer(response, this.stop()),
			'GET state': (_request, response) => answer(response, this.state()),
			'POST measure': (_request, response, url) => answer(response, this.measure(Math.max(1, Math.min(1024, Number(url.searchParams.get('bars')) || 16)))),
		};
	}

	private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
		if (!loopbackRequest(this.bound, request.headers.host, request.headers.origin)) return sendJson(response, 403, { error: 'loopback only' });
		const url = new URL(request.url ?? '/', `http://127.0.0.1:${this.bound}`);
		const path = pathBelowToken(url.pathname, this.options.token);
		if (path === undefined) return sendJson(response, 404, { error: 'not found' });
		// The page's own addresses are relative to the folder of its token.
		if (path === '' && !url.pathname.endsWith('/')) {
			response.writeHead(301, { location: `${url.pathname}/` });
			return void response.end();
		}
		const route = this.routes[`${request.method} ${path}`];
		if (route) return route(request, response, url);
		if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'method not allowed' });
		if (PAGE_FILES.has(path)) return sendFile(request, response, join(this.options.pageDir, path));
		const extra = path.startsWith('extra/') ? this.options.extra?.(path.slice('extra/'.length)) : undefined;
		if (extra) return sendFile(request, response, extra);
		const file = readFilePath(path);
		const root = file && this.options.roots()[file.root];
		if (!file || !root) return sendJson(response, 404, { error: 'not found' });
		await sendFile(request, response, join(root, ...file.segments));
		if (response.statusCode < 400) this.files.sent++;
		else if (this.files.missing.length < 20) this.files.missing.push(path);
	}
}

async function answer(response: ServerResponse, result: Promise<unknown>): Promise<void> {
	const value = await result;
	sendJson(response, value === undefined ? 503 : 200, value ?? { error: 'no engine page answered' });
}

/** The page. Its addresses are relative, so they stay below the token; no referrer leaves it with the token in. */
const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${ENGINE_PAGE_TITLE}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="engine.css">
</head>
<body>
<div id="unlock" hidden>Click to enable sound</div>
<div id="code" hidden></div>
<div id="status"></div>
<script type="module" src="engine.js"></script>
</body>
</html>
`;
