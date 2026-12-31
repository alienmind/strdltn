// A headless Chrome with a throwaway profile, silent on the speakers, on a folder of static files, for the tests of the web
// pages. `CHROME` is the browser to use.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const CHROME = process.env.CHROME ?? { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const SHOTS = '.strdltn/tmp/shots';
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function until(what, test, ms = 15_000) {
	for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
		const value = await test();
		if (value) return value;
	}
	throw new Error(`waited ${ms} ms for: ${what}`);
}

/**
 * `site` is what a test does to the server: `down` answers nothing, `signIn` answers a page with the server's own form, and
 * `files` has other contents for some paths.
 */
export function serve(folder, site, port = 0) {
	const root = resolve(folder);
	const server = createServer((request, response) => {
		const path = resolve(root, `.${decodeURIComponent(new URL(request.url, 'http://x').pathname)}`.replace(/\/$/, '/index.html'));
		// A sound whose server never answers.
		if (path.endsWith('hangs.wav')) return;
		if (site.down) return request.socket.destroy();
		if (site.signIn) return response.writeHead(403, { 'content-type': TYPES['.html'] }).end('<p>Sign in</p>');
		try {
			if (!path.startsWith(root + sep)) throw new Error('outside');
			const body = site.files[path.slice(root.length + 1)] ?? readFileSync(path);
			response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain; charset=utf-8' }).end(body);
		} catch {
			response.writeHead(404).end('not found');
		}
	});
	return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)));
}

/** The one tab of a new Chrome, spoken to over its DevTools socket. */
async function openChrome(profile) {
	const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--no-first-run', '--window-size=1600,1000', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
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
		if (!(target instanceof AudioDestinationNode) || this.context instanceof OfflineAudioContext) return connect.call(this, target, ...rest);
		const context = this.context;
		if (!context.meter) { context.meter = context.createAnalyser(); connect.call(context.meter, target); window.meter = context.meter; }
		return connect.call(this, context.meter, ...rest);
	};
	window.peak = () => { if (!window.meter) return 0; const data = new Float32Array(window.meter.fftSize); window.meter.getFloatTimeDomainData(data); return Math.max(...data.map(Math.abs)); };
}`;

/** What a test does on the page: run code in it, press keys, click, look. */
function driver({ send }) {
	const js = async (expression) => {
		const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	};
	const mouse = async (x, y, types = ['mousePressed', 'mouseReleased'], button = 'left') => {
		for (const type of types) await send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
	};
	return {
		js,
		mouse,
		/** `selector`, for the first element in sight that has it, or an expression that gives the element. */
		click: async (selector) => {
			const place = await js(`(() => { const node = ${/^[(]/.test(selector) ? selector : `(() => { const all = [...document.querySelectorAll(${JSON.stringify(selector)})]; return all.find((one) => one.getClientRects().length) ?? all[0]; })()`}; if (!node) return null; node.scrollIntoView({ block: 'nearest' }); const r = node.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
			if (!place) throw new Error(`nothing to click: ${selector}`);
			await mouse(...place);
		},
		/** `held`: 1 Alt, 2 Ctrl, 4 Meta, 8 Shift. */
		press: async (key, code, held = 0, text = undefined) => {
			const windowsVirtualKeyCode = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46 }[key] ?? key.toUpperCase().charCodeAt(0);
			await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, modifiers: held, windowsVirtualKeyCode, text });
			await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers: held, windowsVirtualKeyCode });
		},
		type: (text) => send('Input.insertText', { text }),
		load: async (address) => {
			await send('Page.navigate', { url: 'about:blank' });
			await send('Page.navigate', { url: address });
		},
		shot: async (name) => {
			mkdirSync(SHOTS, { recursive: true });
			writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
		},
		heard: () => until('sound', async () => (await js('peak()')) > 0.01, 20_000).then(() => true, () => false),
	};
}

/** Runs `test(tab, base, check)` on the files of `folder`, or on `url`. True when every check passed. */
export async function testPage({ folder, url }, test) {
	const profile = mkdtempSync(join(tmpdir(), 'strdltn-web-'));
	const site = { down: false, signIn: false, files: {} };
	const server = url ? undefined : await serve(folder, site);
	const tab = await openChrome(profile);
	const checks = [];
	const check = (name, ok, detail = '') => {
		checks.push(!!ok);
		console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${JSON.stringify(detail)}`}`);
	};
	try {
		await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: METER });
		await test({ ...tab, ...driver(tab), site }, url ?? `http://127.0.0.1:${server.address().port}/`, check);
	} catch (error) {
		check('the test ran to its end', false, error.message);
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
	console.log(`${folder}: ${checks.filter(Boolean).length} of ${checks.length} passed`);
	return checks.every(Boolean);
}
