// Drives the web editor (dist-web/, `pnpm build:web`) in a headless Chrome with a throwaway profile, silent on the
// speakers. `CHROME` is the browser to use, `WEB_URL` a page that is served already.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const CHROME = process.env.CHROME ?? { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const SHOTS = '.strdltn/tmp/shots';
const root = resolve('dist-web');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function until(what, test, ms = 15_000) {
	for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
		const value = await test();
		if (value) return value;
	}
	throw new Error(`waited ${ms} ms for: ${what}`);
}

function serve() {
	const server = createServer((request, response) => {
		const path = resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://x').pathname)}`.replace(/\/$/, '/index.html'));
		try {
			if (!path.startsWith(root + sep)) throw new Error('outside');
			const body = readFileSync(path);
			response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain; charset=utf-8' }).end(body);
		} catch {
			response.writeHead(404).end('not found');
		}
	});
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/** The one tab of a new Chrome, spoken to over its DevTools socket. */
async function openChrome(profile) {
	const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--no-first-run', '--window-size=1200,800', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
	const port = await until('Chrome', () => {
		try {
			return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
		} catch {
			return undefined; // Not written yet.
		}
	});
	const [tab] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((target) => target.type === 'page');
	const socket = new WebSocket(tab.webSocketDebuggerUrl);
	await new Promise((done) => socket.addEventListener('open', done, { once: true }));
	const waiting = new Map();
	const problems = [];
	let asked = 0;
	const send = (method, params = {}) => new Promise((done, fail) => {
		waiting.set(++asked, { done, fail });
		socket.send(JSON.stringify({ id: asked, method, params }));
	});
	socket.addEventListener('message', ({ data }) => {
		const message = JSON.parse(data);
		if (message.method === 'Runtime.exceptionThrown') problems.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
		// A question of the page (replace the song?) is answered with yes.
		if (message.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true });
		const { done, fail } = waiting.get(message.id) ?? {};
		waiting.delete(message.id);
		if (message.error) fail?.(new Error(message.error.message));
		else done?.(message.result);
	});
	await Promise.all([send('Runtime.enable'), send('Page.enable')]);
	return { chrome, send, problems };
}

/** Runs in the page before it: everything that goes to the speakers passes a meter first. */
const METER = `{
	const connect = AudioNode.prototype.connect;
	AudioNode.prototype.connect = function (target, ...rest) {
		if (!(target instanceof AudioDestinationNode)) return connect.call(this, target, ...rest);
		const context = this.context;
		if (!context.meter) { context.meter = context.createAnalyser(); connect.call(context.meter, target); window.meter = context.meter; }
		return connect.call(this, context.meter, ...rest);
	};
	window.peak = () => { if (!window.meter) return 0; const data = new Float32Array(window.meter.fftSize); window.meter.getFloatTimeDomainData(data); return Math.max(...data.map(Math.abs)); };
}`;

const LINKED = '// from a link: ñ 🎹\nsetcpm(120/4)\n$: s("sawtooth*4").note("c2").gain(.5)\n';
const oldForm = (song) => `#${encodeURIComponent(Buffer.from(song).toString('base64'))}`;

async function run({ send, problems }, base) {
	const checks = [];
	const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail }) && console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${JSON.stringify(detail)}`}`);
	const js = async (expression) => {
		const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	const view = `(document.querySelector('.cm-content').cmTile ?? document.querySelector('.cm-content').cmView).view`;
	const text = () => js(`${view}.state.doc.toString()`);
	const shown = (id) => js(`!document.getElementById('${id}').hidden && document.getElementById('${id}').textContent.trim()`);
	const status = () => js(`document.getElementById('status').textContent`);
	const click = async (id) => {
		const [x, y] = await js(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
		for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
	};
	const load = async (address) => {
		await send('Page.navigate', { url: 'about:blank' });
		await send('Page.navigate', { url: address });
		await until('the editor', () => js(`!!document.querySelector('.cm-content')`));
	};
	const shot = async (name) => {
		mkdirSync(SHOTS, { recursive: true });
		writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
	};
	const heard = () => until('sound', async () => (await js('peak()')) > 0.01, 20_000).then(() => true, () => false);

	await send('Page.addScriptToEvaluateOnNewDocument', { source: METER });
	await load(base);
	check('the first visit shows the demo', (await text()).includes('On My Way to Hell'), (await text()).slice(0, 80));
	await until('the sounds', async () => (await status()) === 'ready', 30_000);
	await click('play');
	check('the demo is heard after one click', await heard(), { status: await status(), problem: await shown('problem') });
	await sleep(3000);
	await shot('web-demo');
	check('the demo has no error', !(await shown('problem')), await shown('problem'));
	check('the readouts follow the song', (await js(`document.getElementById('tempo').textContent`)) === '137' && (await js(`document.querySelector('.bar-beat').textContent`)) !== '001.1', await js(`document.querySelector('header').innerText`));
	await click('stop');
	check('Stop stops it', await until('stopped', async () => (await status()) === 'stopped', 3000).catch(() => false));

	await js(`${view}.dispatch({ changes: { from: 0, insert: '// my edit\\n' } })`);
	await sleep(2600);
	const own = await text();
	await load(base + oldForm(LINKED));
	check('a link in the old form of strudel.cc opens', (await text()) === LINKED, await text());
	check('it says it comes from a link', await shown('from-link'));
	check('the address is short again', (await js('location.hash')) === '');
	await sleep(1500);
	check('it does not play by itself', (await status()) !== 'playing' && (await js('peak()')) === 0, await status());
	await shot('web-link');
	await until('the sounds', async () => (await status()) === 'ready', 30_000);
	await click('play');
	check('it plays after a click', await heard(), await status());
	await click('share');
	const links = await js(`[document.getElementById('link-ours').value, document.getElementById('link-strudel').value]`);
	check('Share gives a link here and to strudel.cc', links[0].startsWith(`${base}#~`) && links[1].startsWith('https://strudel.cc/#~'), links);
	await shot('web-share');
	await click('link-close');
	await click('back');
	check('the own song is still there', (await text()) === own, (await text()).slice(0, 60));
	check('and the one from the link stopped', await until('stopped', async () => (await status()) === 'stopped', 3000).catch(() => false), await status());

	await load(links[0]);
	check('our own link opens', (await text()) === LINKED);
	await js(`${view}.dispatch({ changes: { from: 0, insert: '// edited\\n' } })`);
	await sleep(2600);
	await send('Page.reload');
	await until('the page again', () => js(`document.querySelector('.cm-content')?.textContent.includes('edited')`)).catch(() => undefined);
	check('a reload keeps the edits', (await text()).startsWith('// edited'), (await text()).slice(0, 60));
	await js(`sessionStorage.setItem('strdltn.pendingLink', ${JSON.stringify(oldForm(LINKED))})`);
	await send('Page.reload');
	await sleep(1500);
	check('a link from before the sign-in opens', (await text()) === LINKED, (await text()).slice(0, 60));
	await load(`${links[0].slice(0, -20)}`);
	check('a damaged link says so', String(await shown('problem')).includes('was not opened'), await shown('problem'));

	await js(`${view}.dispatch({ changes: { from: 0, to: ${view}.state.doc.length, insert: 's("bd*4"' } })`);
	await until('the sounds', async () => (await status()) === 'ready', 30_000);
	await click('play');
	check('a mistake in the code is shown', await until('the error', () => shown('problem'), 5000).catch(() => false));
	check('no error in the page', !problems.length, problems.slice(0, 3));
	return checks;
}

const profile = mkdtempSync(join(tmpdir(), 'strdltn-web-'));
const server = process.env.WEB_URL ? undefined : await serve();
const tab = await openChrome(profile);
let checks = [{ ok: false }];
try {
	checks = await run(tab, process.env.WEB_URL ?? `http://127.0.0.1:${server.address().port}/`);
} finally {
	const gone = new Promise((done) => tab.chrome.once('exit', done));
	void tab.send('Browser.close').catch(() => tab.chrome.kill());
	await Promise.race([gone, sleep(4000)]);
	server?.close();
	try {
		rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
	} catch (error) {
		// Windows holds the files of a Chrome that has just ended for a while. The folder is in the temporary folder.
		console.warn(`profile not removed: ${error.message}`);
	}
}
const failed = checks.filter((one) => !one.ok).length;
console.log(`${checks.length - failed} of ${checks.length} passed`);
process.exit(failed ? 1 : 0);
