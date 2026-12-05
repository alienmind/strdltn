import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { EngineServer } from './engineServer.ts';

const TOKEN = 'k3y';
const dir = mkdtempSync(join(tmpdir(), 'strdltn-engine-'));
writeFileSync(join(dir, 'kick.wav'), 'RIFF....WAVE');
writeFileSync(join(dir, 'secret.txt'), 'no');
writeFileSync(join(dir, 'engine.js'), '// page');
const server = new EngineServer({ port: 0, token: TOKEN, pageDir: dir, roots: () => [dir], ask: async (q) => ({ asked: q.type === 'cacheFiles' ? q.base : q.type }) });

before(() => server.listen());
after(async () => {
	await server.close();
	rmSync(dir, { recursive: true, force: true });
});

/** A raw request, so that the Host and Origin headers are ours to set. */
function get(path: string, headers: Record<string, string> = {}, method = 'GET', body?: string): Promise<{ status: number; text: string; headers: Record<string, unknown> }> {
	return new Promise((resolve, reject) => {
		const req = request({ host: '127.0.0.1', port: server.port, path, method, headers: { host: `127.0.0.1:${server.port}`, ...headers } }, (res) => {
			let text = '';
			res.setEncoding('utf8');
			res.on('data', (chunk: string) => (text += chunk));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, text, headers: res.headers }));
		});
		req.on('error', reject);
		req.end(body);
	});
}

test('the page and its bundle are served below the token only', async () => {
	assert.equal((await get(`/${TOKEN}/`)).status, 200);
	assert.match((await get(`/${TOKEN}/`)).text, /<title>strdltn engine<\/title>/);
	assert.equal((await get(`/${TOKEN}`)).status, 301);
	assert.equal((await get(`/${TOKEN}/engine.js`)).text, '// page');
	assert.equal((await get('/')).status, 404);
	assert.equal((await get('/engine.js')).status, 404);
	assert.equal((await get('/wrong/engine.js')).status, 404);
});

test('another host name or another origin gets nothing', async () => {
	assert.equal((await get(`/${TOKEN}/`, { host: `evil.example:${server.port}` })).status, 403);
	assert.equal((await get(`/${TOKEN}/`, { origin: 'http://evil.example' })).status, 403);
	assert.equal((await get(`/${TOKEN}/`, { origin: `http://localhost:${server.port}` })).status, 200);
});

test('workspace files: sounds and maps only, never above a root', async () => {
	assert.equal((await get(`/${TOKEN}/files/0/kick.wav`)).status, 200);
	assert.equal((await get(`/${TOKEN}/files/0/kick.wav`, { range: 'bytes=0-3' })).text, 'RIFF');
	assert.equal((await get(`/${TOKEN}/files/0/secret.txt`)).status, 404);
	assert.equal((await get(`/${TOKEN}/files/0/..%2Fkick.wav`)).status, 404);
	assert.equal((await get(`/${TOKEN}/files/1/kick.wav`)).status, 404);
	assert.equal((await get(`/x/files/0/kick.wav`)).status, 404);
});

test('a question of the page is answered in the response', async () => {
	const answer = await get(`/${TOKEN}/ask`, { 'content-type': 'application/json' }, 'POST', JSON.stringify({ type: 'cacheFiles', base: 'https://a/', files: [] }));
	assert.deepEqual(JSON.parse(answer.text), { asked: 'https://a/' });
	assert.equal((await get(`/${TOKEN}/ask`, {}, 'POST', '{"type":"other"}')).status, 400);
});

test('without a page a command has no answer', async () => {
	assert.equal(await server.stop(), undefined);
	assert.equal((await get(`/${TOKEN}/stop`, {}, 'POST')).status, 503);
});

test('a command goes down the event stream and its answer comes back up', async () => {
	const events = request({ host: '127.0.0.1', port: server.port, path: `/${TOKEN}/events`, headers: { host: `127.0.0.1:${server.port}` } });
	const command = new Promise<{ id: number; type: string }>((resolve) => {
		events.on('response', (res) => {
			res.setEncoding('utf8');
			res.on('data', (chunk: string) => {
				const data = /^data: (.*)$/m.exec(chunk)?.[1];
				if (data) resolve(JSON.parse(data));
			});
		});
	});
	events.end();
	const connected = await new Promise<boolean>((resolve) => server.channel.onConnection(resolve));
	assert.equal(connected, true);
	const stopped = server.stop();
	const sent = await command;
	assert.equal(sent.type, 'stop');
	const report = await get(`/${TOKEN}/report`, {}, 'POST', JSON.stringify({ type: 'answer', id: sent.id, result: { ok: true } }));
	assert.equal(report.status, 200);
	assert.deepEqual(await stopped, { ok: true });
	assert.equal((await get(`/${TOKEN}/report`, {}, 'POST', '{"type":"nonsense"}')).status, 400);
	events.destroy();
});

test('a take comes as raw parts and one last POST, and reaches the host as a WAV', async () => {
	const reports: unknown[] = [];
	const stop = server.channel.onReport((report) => reports.push(report));
	const part = (i: number, bytes: string) => get(`/${TOKEN}/take?take=7&part=${i}`, { 'content-type': 'application/octet-stream' }, 'POST', bytes);
	assert.equal((await part(0, 'abcdefgh')).status, 200);
	assert.equal((await part(1, 'ijkl')).status, 200);
	assert.equal((await get(`/${TOKEN}/take?take=7&done=1&kind=record&frames=3&rate=48000&peak=0.5&seconds=1`, {}, 'POST')).status, 200);
	stop();
	const take = reports.find((r) => (r as { type: string }).type === 'take') as { take: number; result: { ok: boolean; wav: Uint8Array; kind: string } };
	assert.equal(take.take, 7);
	assert.equal(take.result.ok, true);
	assert.equal(take.result.kind, 'record');
	assert.equal(take.result.wav.length, 44 + 12);
	assert.equal(new TextDecoder().decode(take.result.wav.slice(44)), 'abcdefghijkl');
	assert.equal((await get(`/${TOKEN}/take?take=8&part=1`, {}, 'POST', 'xxxx')).status, 400);
	assert.equal((await get(`/${TOKEN}/take?nothing=1`, {}, 'POST')).status, 400);
});
