// The relay to GitHub on this computer, with a GitHub in memory behind it, for the test of the pages of git. The user of this
// GitHub is always signed in and always says yes.
import { createServer } from 'node:http';
import { FakeAccount } from '../../src/gitRelay/fakeAccount.ts';
import { relay } from '../../src/gitRelay/relay.ts';

/** `editor` is the address of the page. `state.down` answers nothing, as without a network. */
export async function serveRelay(editor) {
	const state = { down: false };
	let account;
	let env;
	let place;
	const server = createServer(async (request, response) => {
		if (state.down) return request.socket.destroy();
		const url = new URL(request.url, place.web);
		if (url.pathname === '/login/oauth/authorize') {
			const back = `${url.searchParams.get('redirect_uri')}?${new URLSearchParams({ code: 'good', state: url.searchParams.get('state') })}`;
			return response.writeHead(302, { location: back }).end();
		}
		const parts = [];
		for await (const part of request) parts.push(part);
		const { host: _host, connection: _connection, ...headers } = request.headers;
		const answer = await relay(new Request(url, { method: request.method, headers, ...(parts.length ? { body: Buffer.concat(parts) } : {}) }), env, { fetch: account.fetch, place });
		const given = Object.fromEntries([...answer.headers].filter(([name]) => name !== 'set-cookie'));
		response.writeHead(answer.status, { ...given, ...(answer.headers.getSetCookie().length ? { 'set-cookie': answer.headers.getSetCookie() } : {}) }).end(Buffer.from(await answer.arrayBuffer()));
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', done));
	const address = `http://127.0.0.1:${server.address().port}`;
	place = { web: address, api: 'https://api.github.com' };
	account = new FakeAccount(place);
	env = { GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret', GITHUB_APP: 'app', SESSION_KEY: btoa('k'.repeat(32)), EDITORS: editor, USERS: 'me' };
	return { address, account, state, close: () => server.close() };
}
