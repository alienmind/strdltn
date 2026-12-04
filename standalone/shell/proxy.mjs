// A small reverse proxy in front of the Code-OSS server. It passes every request and
// WebSocket through unchanged, except the top-level page: there it rewrites the JSON in
// <meta id="vscode-workbench-web-configuration">, which workbench.js hands to
// create() as IWorkbenchConstructionOptions. That is how the launcher sets the product
// name, the default settings and the webview origin without editing a file of the server.
import { request, createServer } from 'node:http';
import { connect } from 'node:net';

const CONFIG_META = /(<meta id="vscode-workbench-web-configuration" data-settings=")([^"]*)(")/;
const BASE_META = /<meta id="vscode-workbench-web-base-url" data-settings="([^"]*)"/;

const unescapeHtml = (text) =>
	text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]);
const escapeHtml = (text) =>
	text.replace(/[<>"'&]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '&': '&amp;' })[char]);

// Webviews of the web workbench load from webviewContentExternalBaseUrlTemplate, which in
// VSCodium's product.json is Microsoft's vscode-cdn.net. pre/index.html only starts when its
// hostname begins with a hash of the parent origin ({{uuid}}). Chrome resolves every
// *.localhost name to the loopback, so <hash>.localhost:<port> gives each webview its own
// origin, served by the same local server, as on the CDN.
function webviewTemplate(publicPort, baseUrl) {
	return `http://{{uuid}}.localhost:${publicPort}${baseUrl}/out/vs/workbench/contrib/webview/browser/pre/`;
}

export function rewritePage(html, { publicPort, options }) {
	const baseUrl = unescapeHtml(BASE_META.exec(html)?.[1] ?? '');
	return html.replace(CONFIG_META, (_, head, encoded, tail) => {
		const config = JSON.parse(unescapeHtml(encoded));
		config.productConfiguration = {
			...config.productConfiguration,
			webviewContentExternalBaseUrlTemplate: webviewTemplate(publicPort, baseUrl),
			...options.productConfiguration,
		};
		config.configurationDefaults = { ...config.configurationDefaults, ...options.configurationDefaults };
		if (options.windowIndicator) config.windowIndicator = options.windowIndicator;
		return head + escapeHtml(JSON.stringify(config)) + tail;
	});
}

// The server's CSP allows frames from 'self' and *.vscode-cdn.net only.
export function rewriteCsp(csp, publicPort) {
	return csp.replace('frame-src ', `frame-src http://*.localhost:${publicPort} `);
}

function isTopLevelPage(req) {
	const path = new URL(req.url, 'http://x').pathname;
	return req.method === 'GET' && path === '/' && !/\.localhost(:\d+)?$/.test(req.headers.host ?? '');
}

function forward(req, res, upstreamPort) {
	const upstream = request({ host: '127.0.0.1', port: upstreamPort, method: req.method, path: req.url, headers: req.headers }, (answer) => {
		res.writeHead(answer.statusCode ?? 502, answer.headers);
		answer.pipe(res);
	});
	upstream.on('error', (error) => {
		res.writeHead(502, { 'Content-Type': 'text/plain' });
		res.end(`upstream: ${error.message}`);
	});
	req.pipe(upstream);
}

function servePage(req, res, upstreamPort, settings) {
	// Ask for the page without compression so it can be rewritten as text.
	const headers = { ...req.headers, 'accept-encoding': 'identity' };
	const upstream = request({ host: '127.0.0.1', port: upstreamPort, method: 'GET', path: req.url, headers }, (answer) => {
		const chunks = [];
		answer.on('data', (chunk) => chunks.push(chunk));
		answer.on('end', () => {
			const out = { ...answer.headers };
			let body = Buffer.concat(chunks);
			if (answer.statusCode === 200 && String(out['content-type']).startsWith('text/html')) {
				body = Buffer.from(rewritePage(body.toString('utf8'), settings));
				if (out['content-security-policy']) out['content-security-policy'] = rewriteCsp(out['content-security-policy'], settings.publicPort);
			}
			out['content-length'] = String(body.length);
			res.writeHead(answer.statusCode ?? 502, out);
			res.end(body);
		});
	});
	upstream.on('error', (error) => {
		res.writeHead(502, { 'Content-Type': 'text/plain' });
		res.end(`upstream: ${error.message}`);
	});
	upstream.end();
}

// The workbench talks to the extension host over a WebSocket: pass the upgrade through as raw bytes.
function tunnel(req, socket, head, upstreamPort) {
	const upstream = connect(upstreamPort, '127.0.0.1', () => {
		const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
		for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
		upstream.write(lines.join('\r\n') + '\r\n\r\n');
		if (head.length) upstream.write(head);
		upstream.pipe(socket);
		socket.pipe(upstream);
	});
	const close = () => {
		upstream.destroy();
		socket.destroy();
	};
	upstream.on('error', close);
	socket.on('error', close);
}

export function startProxy({ publicPort, upstreamPort, options }) {
	const settings = { publicPort, options };
	const server = createServer((req, res) => (isTopLevelPage(req) ? servePage(req, res, upstreamPort, settings) : forward(req, res, upstreamPort)));
	server.on('upgrade', (req, socket, head) => tunnel(req, socket, head, upstreamPort));
	return new Promise((resolveListen, reject) => {
		server.once('error', reject);
		server.listen(publicPort, '127.0.0.1', () => resolveListen(server));
	});
}
