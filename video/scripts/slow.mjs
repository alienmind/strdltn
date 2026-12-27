// A take in slow motion (CAP_SLOW=4): every clock of the window, of its pages, of the driver and of the runner goes that
// many times slower, so each second of the video has that many times longer to be drawn and saved. The pictures and the
// sound then have the times of the slowed clock, and nothing after the take knows of it (doc/VIDEO.md, "Slow motion").
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SHIM = join(import.meta.dirname, 'slow-page.js');
const source = readFileSync(SHIM, 'utf8');

/** The time of a DevTools event (the wall clock, in seconds) on this process's clock. */
export const slowed = (seconds) => (globalThis.__slow ? globalThis.__slow.slowed(seconds * 1000) / 1000 : seconds);

/**
 * Puts the slowed clocks into every page of the window on `port`, now and as they open, before their own scripts run.
 * `start(factor)` slows them all and answers the moment, for the driver.
 */
export async function slowMotion(port) {
	(0, eval)(source);
	const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
	const socket = new WebSocket(webSocketDebuggerUrl);
	await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('no DevTools connection for the slow motion')); });
	const pages = new Set();
	const answers = new Map();
	let id = 0;
	let state = null;
	const send = (method, params, sessionId) => new Promise((done) => {
		answers.set(++id, done);
		socket.send(JSON.stringify({ id, method, params, sessionId }));
	});
	const watch = (sessionId) => send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId);
	const setIn = (sessionId) => {
		const expression = `__slow.set(${state.at}, ${state.factor})`;
		void send('Page.addScriptToEvaluateOnNewDocument', { source: expression }, sessionId);
		void send('Animation.enable', {}, sessionId);
		void send('Animation.setPlaybackRate', { playbackRate: 1 / state.factor }, sessionId);
		// The frame in a web page is a document of its own, with clocks of its own.
		return send('Runtime.evaluate', { expression: `for (const w of [window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })]) try { w?.__slow?.set(${state.at}, ${state.factor}) } catch {}` }, sessionId);
	};
	const attached = ({ sessionId, targetInfo }) => {
		if (['page', 'iframe', 'webview'].includes(targetInfo.type)) {
			pages.add(sessionId);
			void send('Page.enable', {}, sessionId);
			void send('Page.addScriptToEvaluateOnNewDocument', { source }, sessionId);
			void send('Runtime.evaluate', { expression: source }, sessionId);
			if (state) void setIn(sessionId);
			void watch(sessionId);
		}
		void send('Runtime.runIfWaitingForDebugger', {}, sessionId);
	};
	socket.onmessage = (event) => {
		const message = JSON.parse(event.data);
		if (message.id) {
			if (message.error) console.log('[slow]', message.error.message);
			answers.get(message.id)?.(message);
			answers.delete(message.id);
		} else if (message.method === 'Target.attachedToTarget') attached(message.params);
		else if (message.method === 'Target.detachedFromTarget') pages.delete(message.params.sessionId);
	};
	await watch();
	const sounds = async () => {
		const expression = `JSON.stringify([window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })].flatMap((w) => { try { return w?.__slow?.contexts() ?? [] } catch { return [] } }))`;
		const said = await Promise.all([...pages].map((page) => send('Runtime.evaluate', { expression, returnByValue: true }, page)));
		return said.flatMap((r) => JSON.parse(r.result?.result?.value ?? '[]'));
	};
	return {
		start: async (factor) => {
			// Half a second ahead, so every process has it before it counts.
			state = { at: globalThis.__slow.wall() + 500, factor };
			globalThis.__slow.set(state.at, factor);
			await Promise.all([...pages].map(setIn));
			await new Promise((done) => { setTimeout(done, 500); });
			// The song plays by now. A page whose sound was made before these clocks were in it plays on at its normal speed.
			const paced = (await sounds()).filter((s) => s.slow).length;
			console.log(`[slow] ${factor} times slower, in ${pages.size} pages, ${paced} with sound`);
			if (!paced) throw new Error('no sound was slowed: the song would run away from the picture');
			return state;
		},
		/** How well each page's sound kept to the slowed clock. */
		report: async () => console.log('[slow] sound', JSON.stringify(await sounds())),
		close: () => socket.close(),
	};
}
