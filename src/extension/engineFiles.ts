// The files the engine server sends: its own page and bundle, and the workspace's sample files, with a single byte
// range when asked (a browser's media loader asks for one). No `vscode` import: Node runs this file as it is.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname } from 'node:path';
import { byteRange } from '../shared/byteRange.ts';
import { bytesReplacer } from '../shared/bytesJson.ts';

const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.map': 'application/json; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.wav': 'audio/wav',
	'.mp3': 'audio/mpeg',
	'.ogg': 'audio/ogg',
	'.flac': 'audio/flac',
	'.m4a': 'audio/mp4',
	'.aac': 'audio/aac',
	'.aif': 'audio/aiff',
	'.aiff': 'audio/aiff',
	// Firmwares: WebAssembly.compileStreaming wants this type; a package is a zip; an FM-1 update is bytes.
	'.wasm': 'application/wasm',
	'.zip': 'application/zip',
};

/** Every answer: never cached (a token in the path changes per session, files change on disk), never framed. */
const COMMON = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
	response.writeHead(status, { ...COMMON, 'content-type': 'application/json; charset=utf-8' });
	response.end(JSON.stringify(body, bytesReplacer));
}

export function sendText(response: ServerResponse, type: string, text: string): void {
	response.writeHead(200, { ...COMMON, 'content-type': type });
	response.end(text);
}

/** Sends a file, with a single byte range when asked. 404 when it is not a file. */
export async function sendFile(request: IncomingMessage, response: ServerResponse, file: string): Promise<void> {
	const info = await stat(file).catch(() => undefined);
	if (!info?.isFile()) return sendJson(response, 404, { error: 'not found' });
	const headers = { ...COMMON, 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
	const range = byteRange(request.headers.range, info.size);
	if (range === 'unsatisfiable') {
		response.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}` });
		return void response.end();
	}
	const { start, end } = range ?? { start: 0, end: info.size - 1 };
	response.writeHead(range ? 206 : 200, {
		...headers,
		'content-length': String(info.size ? end - start + 1 : 0),
		...(range ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {}),
	});
	if (request.method === 'HEAD' || !info.size) return void response.end();
	createReadStream(file, { start, end }).pipe(response);
}

/** The body of a request as bytes, refused past `max` bytes. */
export async function readRaw(request: IncomingMessage, max: number): Promise<Buffer> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of request as AsyncIterable<Buffer>) {
		size += chunk.length;
		if (size > max) throw new Error('body too large');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/** The body of a request as text, refused past `max` bytes. */
export async function readBody(request: IncomingMessage, max: number): Promise<string> {
	return (await readRaw(request, max)).toString('utf8');
}

/** The body as JSON, or undefined when it is not JSON: the caller reads it as `unknown` either way. */
export async function readJson(request: IncomingMessage, max: number): Promise<unknown> {
	const text = await readBody(request, max);
	try {
		return JSON.parse(text);
	} catch {
		// Not JSON is the same as nothing for a reader of `unknown`.
		return undefined;
	}
}
