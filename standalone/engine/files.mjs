// The files the engine server sends: the page and its bundle, the sample folders, and the sample map of a `github:`
// pack that is a folder we have on disk at the same commit.
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { byteRange } from '../../src/shared/byteRange.ts';
import { githubPack, safeRef } from '../../src/shared/githubPack.ts';

const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.map': 'application/json; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.wav': 'audio/wav',
	'.mp3': 'audio/mpeg',
	'.ogg': 'audio/ogg',
	'.flac': 'audio/flac',
	'.m4a': 'audio/mp4',
	'.aif': 'audio/aiff',
	'.aiff': 'audio/aiff',
};

/** `file` below `root`, or undefined when the path climbs out of it. */
export function inside(root, path) {
	const file = resolve(root, `.${sep}${path}`);
	const rel = relative(root, file);
	return rel && !rel.startsWith('..') && !rel.includes(`..${sep}`) ? file : undefined;
}

/** Sends a file, with a single byte range when asked. 404 when it is not a file. */
export async function sendFile(request, response, file) {
	let info;
	try {
		info = await stat(file);
	} catch {
		// A missing file is an ordinary 404, not a server error.
		info = undefined;
	}
	if (!info?.isFile()) return sendJson(response, 404, { error: 'not found' });
	const headers = {
		'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
		'accept-ranges': 'bytes',
		'access-control-allow-origin': '*',
		'cache-control': 'no-cache',
	};
	const range = byteRange(request.headers.range, info.size);
	if (range === 'unsatisfiable') {
		response.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}` });
		return response.end();
	}
	const { start, end } = range ?? { start: 0, end: info.size - 1 };
	response.writeHead(range ? 206 : 200, {
		...headers,
		'content-length': String(info.size ? end - start + 1 : 0),
		...(range ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {}),
	});
	if (request.method === 'HEAD' || !info.size) return response.end();
	createReadStream(file, { start, end }).pipe(response);
}

export function sendJson(response, status, body) {
	response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
	response.end(JSON.stringify(body));
}

/** Exit code of `git -C dir diff --quiet ref -- .`: 0 the folder is as at that commit, 1 it differs, 128 unknown ref. */
function gitDiffQuiet(dir, ref) {
	return new Promise((done) => {
		execFile('git', ['-C', dir, 'diff', '--quiet', ref, '--', '.'], { windowsHide: true }, (error) => done(error ? (typeof error.code === 'number' ? error.code : -1) : 0));
	});
}

/**
 * The sample map and base for `source` when it is a `github:` pack of a sample root we have on disk and the folder
 * there is as at the pack's commit (uncommitted changes count as different): then the samples come from here and
 * not from GitHub. Undefined otherwise, and the page fetches the pack from GitHub.
 */
export async function localPack(source, roots, origin) {
	const pack = githubPack(source);
	if (!pack || !safeRef(pack.ref)) return undefined;
	for (const root of roots) {
		if (root.github?.repo !== pack.repo || (root.github.path ?? '') !== pack.path) continue;
		if ((await gitDiffQuiet(root.dir, pack.ref)) !== 0) continue;
		const map = JSON.parse(await readFile(join(root.dir, 'strudel.json'), 'utf8'));
		return { map, base: `${origin}/samples/${encodeURIComponent(root.name)}/` };
	}
	return undefined;
}
