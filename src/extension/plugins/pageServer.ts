// Serves the page of a plugin that uses the camera or the screen to a browser on this computer: a webview has neither.
// Its own server, on 127.0.0.1 with a secret in the path as the engine server's, and a port that stays the same, because a
// browser keeps the camera's permission and the plugin's files (its takes) by the address. Down goes one endless answer
// with the plugin's messages, up go POSTs, both framed (src/shared/framing.ts). No `vscode` import.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { loopbackRequest, pathBelowToken } from '../../shared/enginePage';
import { frame, Unframer } from '../../shared/framing';
import { readRaw, sendFile, sendJson, sendText } from '../engineFiles';

const MAX_UP = 4 * 1024 * 1024;
/** A tab the browser froze reads nothing: past this many bytes on their way, messages are left out. */
const MAX_BEHIND = 32 * 1024 * 1024;
/** A tab that reloads comes back within this; one gone for longer was closed. */
const GONE_MS = 4000;

/** A plugin's page: what it is named in the tab, its file, what it may use, and who hears it. */
export interface ServedPage {
	title: string;
	file: string;
	access: string[];
	message(data: Uint8Array): void;
	connection(connected: boolean): void;
}

interface Place {
	page: ServedPage;
	client?: ServerResponse;
	gone?: ReturnType<typeof setTimeout>;
}

export interface PageServerOptions {
	/** The ports to try, in order; when all are in use, any free one. */
	ports: number[];
	token: string;
	/** The extension's dist/, for the script of the page around the plugin. */
	dist: string;
	log(line: string): void;
}

export class PluginPageServer {
	private readonly places = new Map<string, Place>();
	private readonly server: Server;
	private port = 0;

	constructor(private readonly options: PageServerOptions) {
		this.server = createServer((request, response) => {
			this.handle(request, response).catch((error: unknown) => {
				options.log(`plugin page: ${request.method}: ${String(error)}`);
				if (response.headersSent) response.end();
				else sendJson(response, 500, { error: 'failed' });
			});
		});
	}

	/** Listens; the port it got. */
	async listen(): Promise<number> {
		for (const port of [...this.options.ports, 0]) {
			try {
				await this.listenOn(port);
				break;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' || !port) throw error;
			}
		}
		const address = this.server.address();
		this.port = typeof address === 'object' && address ? address.port : 0;
		return this.port;
	}

	private listenOn(port: number): Promise<void> {
		return new Promise((resolve, reject) => {
			this.server.once('error', reject);
			this.server.listen(port, '127.0.0.1', () => {
				this.server.off('error', reject);
				resolve();
			});
		});
	}

	/** Serves `page` as `name` from now on; its address. A tab that is open there already goes on with it. */
	serve(name: string, page: ServedPage): string {
		const place = this.places.get(name);
		if (place) place.page = page;
		else this.places.set(name, { page });
		return `http://127.0.0.1:${this.port}/${this.options.token}/${encodeURIComponent(name)}/`;
	}

	connected(name: string): boolean {
		return !!this.places.get(name)?.client;
	}

	/** Stops serving `name`; its tab says so. */
	drop(name: string): void {
		const place = this.places.get(name);
		clearTimeout(place?.gone);
		this.places.delete(name);
		place?.client?.end(frame(new Uint8Array(0)));
	}

	send(name: string, data: Uint8Array): void {
		const client = this.places.get(name)?.client;
		if (client && data.length && client.writableLength < MAX_BEHIND) client.write(frame(data));
	}

	close(): void {
		for (const place of this.places.values()) clearTimeout(place.gone);
		this.server.closeAllConnections();
		this.server.close();
	}

	private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
		if (!loopbackRequest(this.port, request.headers.host, request.headers.origin)) return sendJson(response, 403, { error: 'loopback only' });
		const path = pathBelowToken(new URL(request.url ?? '/', 'http://127.0.0.1').pathname, this.options.token);
		const [, name = '', rest] = /^([^/]+)\/([^/]*)$/.exec(path ?? '') ?? [];
		const place = this.places.get(decodeURIComponent(name));
		if (!place) return sendJson(response, 404, { error: 'not found' });
		switch (`${request.method} ${rest}`) {
			case 'GET ':
				return sendText(response, 'text/html; charset=utf-8', shellHtml(place.page));
			case 'GET shell.js':
				return sendFile(request, response, join(this.options.dist, 'plugin-page.js'));
			case 'GET shell.css':
				return sendFile(request, response, join(this.options.dist, 'plugin-page.css'));
			case 'GET page.html':
				return sendFile(request, response, place.page.file);
			case 'GET down':
				return this.connect(place, request, response);
			case 'POST up': {
				const body = await readRaw(request, MAX_UP);
				for (const message of new Unframer(MAX_UP).push(body)) place.page.message(message);
				return sendJson(response, 200, {});
			}
			default:
				return sendJson(response, 404, { error: 'not found' });
		}
	}

	/** The tab opened last has the plugin; the one before it is told with an empty message, and stops asking. */
	private connect(place: Place, request: IncomingMessage, response: ServerResponse): void {
		clearTimeout(place.gone);
		place.client?.end(frame(new Uint8Array(0)));
		place.client = response;
		response.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
		response.flushHeaders();
		place.page.connection(true);
		request.on('close', () => {
			if (place.client !== response) return;
			place.client = undefined;
			place.gone = setTimeout(() => place.page.connection(false), GONE_MS);
		});
	}
}

const escape = (text: string): string => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** The page around the plugin's: it carries the messages. The plugin's page shares its origin, without which a browser gives a frame no camera. */
function shellHtml({ title, access }: ServedPage): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<title>${escape(title)}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="shell.css">
</head>
<body>
<div id="note" role="status" hidden></div>
<iframe title="${escape(title)}" src="page.html" allow="${escape(access.join('; '))}"></iframe>
<script src="shell.js"></script>
</body>
</html>`;
}
