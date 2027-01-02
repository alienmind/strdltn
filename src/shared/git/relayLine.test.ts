import assert from 'node:assert/strict';
import test from 'node:test';
import { Relay } from './relayLine.ts';
import { GitError } from './state.ts';

/** A server that gives these answers, one after the other. */
function relayWith(...answers: (Response | Error)[]) {
	const asked: string[] = [];
	const waited: number[] = [];
	const relay = new Relay('https://git.example.com', async (url, init) => {
		asked.push(`${init.method} ${new URL(url).pathname}`);
		const answer = answers.shift()!;
		if (answer instanceof Error) throw answer;
		return answer;
	}, async (ms) => void waited.push(ms));
	return { relay, asked, waited };
}
const no = (status: number, code: string, headers: Record<string, string> = {}, message = '') => Response.json({ code, message }, { status, headers });
const trouble = (wanted: string) => (error: unknown) => error instanceof GitError && error.trouble === wanted;

test('a token that ended is renewed once, and the request goes again', async () => {
	const { relay, asked } = relayWith(no(401, 'stale'), Response.json({}), Response.json({ default_branch: 'main' }));
	assert.deepEqual(await relay.line('me/songs').json('GET', ''), { default_branch: 'main' });
	assert.deepEqual(asked, ['GET /repos/me/songs', 'POST /refresh', 'GET /repos/me/songs']);
	await assert.rejects(relayWith(no(401, 'stale'), no(401, 'signedOut')).relay.line('a/b').json('GET', ''), trouble('signedOut'));
});

test('GitHub asks for a pause: a short one is waited for', async () => {
	const short = relayWith(no(403, 'github', { 'retry-after': '20' }), Response.json([]));
	await short.relay.line('a/b').json('GET', 'commits');
	assert.deepEqual(short.waited, [20_000]);
	await assert.rejects(relayWith(no(403, 'github', { 'retry-after': '3000' })).relay.line('a/b').json('GET', ''), trouble('busy'));
	await assert.rejects(relayWith(...[1, 2, 3].map(() => no(429, 'github', { 'retry-after': '1' }))).relay.line('a/b').json('GET', ''), trouble('busy'));
});

test('each answer has its trouble', async () => {
	const cases: [Response | Error, string][] = [
		[new TypeError('Failed to fetch'), 'offline'],
		[no(403, 'locked'), 'locked'],
		[no(401, 'signedOut'), 'signedOut'],
		[no(404, 'github'), 'missing'],
		[no(409, 'github'), 'missing'],
		[no(422, 'github'), 'blocked'],
		[no(403, 'github', {}, 'Resource not accessible by integration'), 'refused'],
		[no(502, 'github'), 'busy'],
	];
	for (const [answer, wanted] of cases) await assert.rejects(relayWith(answer).relay.line('a/b').json('GET', ''), trouble(wanted), wanted);
});

test('a server without a relay is none, and nobody signed in is no failure', async () => {
	assert.equal(await relayWith(new Response('<p>hello', { status: 200 })).relay.there(), false);
	assert.equal(await relayWith(Response.json({ git: true })).relay.there(), true);
	assert.equal(await relayWith(no(401, 'signedOut')).relay.session(), undefined);
});
