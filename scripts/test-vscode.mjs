// Runs src/test/m0.ts inside a real desktop VS Code and prints what it recorded.
//
// The instance has its own throwaway profile, so your own settings are not touched.
// `--smoke` (pnpm test:smoke) runs one step per area, for a check during the work.
// `--quick` (pnpm test:quick) runs every step without the long parts (the pack downloads,
// the play of every template file and the wait with a hidden tab); --smoke skips them too.
// `--stress` (pnpm test:stress) measures the sound of the long, heavy song from start to end; no other run plays it.
// Its numbers count only with --audible: a muted Chromium plays into a fake output, and its clock drops slots.
// The full run is the regression test. All of them are silent unless --audible.
//
// Other arguments go to VS Code, for example:
//   pnpm test:vscode -- --autoplay-policy=no-user-gesture-required
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { KNOWN_FAILURES, runFailed } from './known-failures.mjs';
import { dropScript } from './page-drop.mjs';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';

const root = resolve(import.meta.dirname, '..');
// --no-build: for several windows side by side on the same dist/, built once before.
if (!process.argv.includes('--no-build')) execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), '--test'], { cwd: root, stdio: 'inherit' });

// Set VSCODE_EXE to test against a VS Code you already have. Otherwise the stable
// build is downloaded once into .vscode-test/. We do not default to the installed one:
// it refuses to start a second instance while an update is pending.
const executable = process.env.VSCODE_EXE ?? (await downloadAndUnzipVSCode('stable'));
if (!existsSync(executable)) throw new Error(`VS Code not found at ${executable}.`);

const profile = mkdtempSync(join(tmpdir(), 'strdltn-test-'));
const out = join(profile, 'result.json');
// This script may itself be started from a VS Code terminal or extension. Those set
// variables that would make the new Code.exe run as plain Node or attach to the parent.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(ELECTRON_|VSCODE_)/.test(name)));
env.STRDLTN_TEST_OUT = out;
// --smoke (pnpm test:smoke): the smoke suite of src/test/m0.ts, without the long parts as --quick.
const smoke = process.argv.includes('--smoke');
if (smoke) env.STRDLTN_TEST_SMOKE = '1';
// STRDLTN_TEST_STEP=<file.cjs>: only the step in that file (`runStepFile` in src/test/m0.ts).
const stepFile = !!env.STRDLTN_TEST_STEP;
if (stepFile) env.STRDLTN_TEST_ONLY = 'file';
// --stress: only the audio step, on the stress song and all of its 104 bars. STRDLTN_AUDIO_BARS asks for fewer.
if (process.argv.includes('--stress')) {
	env.STRDLTN_TEST_ONLY = 'audio';
	env.STRDLTN_AUDIO_SONG ??= join(root, 'src', 'test', 'stress', 'sea-of-souls.strudel');
	env.STRDLTN_AUDIO_BARS ??= '104';
}
const quick = smoke || process.argv.includes('--quick') || process.env.STRDLTN_TEST_QUICK === '1';
if (quick) env.STRDLTN_TEST_QUICK = '1';
// The test asks for pictures of the window by dropping `<name>.request` files here.
// They end up as .strdltn/tmp/shots/<name>.png, to look at.
const shots = process.env.STRDLTN_SHOTS_DIR ?? join(root, '.strdltn', 'tmp', 'shots');
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const strdltnIgnore = join(root, '.strdltn', '.gitignore');
if (!existsSync(strdltnIgnore)) writeFileSync(strdltnIgnore, '# Managed by strdltn (cache and temporary files). Safe to delete.\n*\n');
env.STRDLTN_TEST_SHOTS = shots;
env.STRDLTN_TEST_FIXTURES = join(root, 'src', 'test', 'fixtures');

// A quiet window for the screenshots: no welcome tab, no git question, no chat panel.
mkdirSync(join(profile, 'user', 'User'), { recursive: true });
writeFileSync(
	join(profile, 'user', 'User', 'settings.json'),
	JSON.stringify({
		'workbench.startupEditor': 'none',
		'git.openRepositoryInParentFolders': 'never',
		'workbench.secondarySideBar.defaultVisibility': 'hidden',
		'chat.commandCenter.enabled': false,
		'window.zoomLevel': 0,
		// Off by default (a slow PC breaks the sound up with them); the test checks what they draw.
		'strdltn.visuals.inEditor': true,
		'strdltn.stage.showCode': true,
		'strdltn.faders.scopes': true,
		// Pictures in another theme: STRDLTN_TEST_THEME="Default Light Modern", or "Default High Contrast".
		...(process.env.STRDLTN_TEST_THEME ? { 'workbench.colorTheme': process.env.STRDLTN_TEST_THEME } : {}),
	}),
);

// --isolated: the window loads copies of the build and of the workspace, kept with its profile, so several windows run
// side by side (scripts/test-lanes.mjs) and a build does not empty the dist/ of a running one. STRDLTN_TEST_EXTENSION
// is another folder to take the build from.
let extension = root;
let workspace = join(root, 'src', 'test', 'workspace');
if (process.argv.includes('--isolated')) {
	const from = process.env.STRDLTN_TEST_EXTENSION ?? root;
	extension = join(profile, 'extension');
	for (const part of ['dist', 'media', 'syntaxes', 'package.json', 'language-configuration.json', 'README.md', 'LICENSE', 'src/test/stress']) cpSync(join(from, part), join(extension, part), { recursive: true });
	cpSync(workspace, join(profile, 'workspace'), { recursive: true });
	workspace = join(profile, 'workspace');
}

const args = [
	`--extensionDevelopmentPath=${extension}`,
	`--extensionTestsPath=${join(extension, 'dist/test/m0.cjs')}`,
	`--user-data-dir=${join(profile, 'user')}`,
	`--extensions-dir=${join(profile, 'extensions')}`,
	'--disable-workspace-trust',
	'--skip-welcome',
	'--skip-release-notes',
	'--disable-updates',
	...process.argv.slice(2).filter((argument) => !['--quick', '--smoke', '--audible', '--stress', '--no-build', '--isolated', '--no-folder'].includes(argument)),
	...(process.argv.includes('--no-folder') ? ['--new-window'] : [workspace]),
];
if (process.argv.includes('--no-folder')) env.STRDLTN_TEST_ONLY = 'noFolder';

// A webview only starts audio after a real click inside it (measured, see
// doc/ARCHITECTURE.md). The extension shows a "Click to enable audio" overlay for that.
// Nobody is there to click in a test, so we click the overlay through the Chrome
// DevTools Protocol. `userGesture: true` makes the browser treat it as a real click.
// Several windows can run side by side, each on its own port.
const DEBUG_PORT = Number(process.env.STRDLTN_TEST_PORT ?? 9339);
args.unshift(`--remote-debugging-port=${DEBUG_PORT}`);
// Silent unless --audible is given: Chromium's own switch. The engine runs as always (the meters, scopes and spectrum
// get their frames), only the output of the window is silent, so the test records the same facts. It goes in front:
// VS Code reads the word after a switch it does not know as its value, and the last word is the folder to open.
const audible = process.argv.includes('--audible');
if (!audible) args.unshift('--mute-audio');
// A window covered by others draws no frames (Chromium stops its requestAnimationFrame), and then a check of a picture
// fails. The run may stand behind the windows of whoever works at the computer, so it draws there too.
args.unshift('--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding');
const overlayScript = (click) => `(() => {
	const documents = [document, ...[...document.querySelectorAll('iframe')].map((frame) => { try { return frame.contentDocument; } catch { return null; } })];
	for (const doc of documents) {
		const overlay = doc?.getElementById('unlock');
		if (overlay?.classList.contains('visible')) { ${click ? 'overlay.click();' : ''} return 'visible'; }
	}
	return 'none';
})()`;

/** One Chrome DevTools Protocol call on one target. Resolves to its result, or undefined. */
function cdp(webSocketUrl, method, params) {
	return new Promise((done) => {
		const socket = new WebSocket(webSocketUrl);
		const finish = (value) => {
			clearTimeout(timer);
			socket.close();
			done(value);
		};
		const timer = setTimeout(() => finish(undefined), 5000);
		socket.onopen = () => socket.send(JSON.stringify({ id: 1, method, params }));
		socket.onmessage = (event) => finish(JSON.parse(event.data).result);
		socket.onerror = () => finish(undefined);
	});
}

/** An answer to the test, written whole before the test can see it: the test reads it as soon as it is there. */
function answer(file, value) {
	writeFileSync(`${file}.part`, JSON.stringify(value));
	renameSync(`${file}.part`, file);
}

const evaluateIn = async (webSocketUrl, expression, userGesture) =>
	(await cdp(webSocketUrl, 'Runtime.evaluate', { expression, userGesture }))?.result?.value;

async function takeRequestedShots(targets) {
	const requests = readdirSync(shots).filter((file) => file.endsWith('.request'));
	if (!requests.length) return;
	const workbench = targets.find((target) => target.type === 'page' && target.url.startsWith('vscode-file://'));
	if (!workbench?.webSocketDebuggerUrl) return;
	// VS Code puts "[Extension Development Host]" in the title of a window with an extension under
	// development, and no setting takes it out. The pictures go into the docs and the manual, where
	// it is noise, so the text is taken out of the title bar before each
	// picture. Only the picture changes: the window keeps its title.
	const untitle = `(() => {
		const walker = document.createTreeWalker(document.querySelector('.part.titlebar') ?? document.body, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (node.nodeValue.includes('[Extension Development Host]')) node.nodeValue = node.nodeValue.split('[Extension Development Host]').join('').replace(/^[\\s-]+/, '');
		}
	})()`;
	for (const request of requests) {
		await evaluateIn(workbench.webSocketDebuggerUrl, untitle, false);
		const picture = await cdp(workbench.webSocketDebuggerUrl, 'Page.captureScreenshot', { format: 'png' });
		// Where the side bar, the editor area and the panel are in the picture: the pictures of the docs are cut
		// from these, not from coordinates guessed for one window size.
		const layout = await evaluateIn(
			workbench.webSocketDebuggerUrl,
			`JSON.stringify(Object.fromEntries(['sidebar', 'editor', 'panel'].map((part) => { const e = document.querySelector('.part.' + part); const r = e && e.offsetParent !== null ? e.getBoundingClientRect() : null; return [part, r && { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }]; })))`,
			false,
		);
		if (layout) writeFileSync(join(shots, request.replace(/\.request$/, '.layout.json')), layout);
		rmSync(join(shots, request), { force: true });
		if (picture?.data) writeFileSync(join(shots, request.replace(/\.request$/, '.png')), Buffer.from(picture.data, 'base64'));
	}
}

/** A DevTools connection kept open for a run of calls, so typing does not open a socket per key. */
async function cdpSession(webSocketUrl) {
	const socket = new WebSocket(webSocketUrl);
	await new Promise((resolve, reject) => {
		socket.onopen = resolve;
		socket.onerror = reject;
	});
	let next = 1;
	const waiting = new Map();
	socket.onmessage = (event) => {
		const reply = JSON.parse(event.data);
		waiting.get(reply.id)?.(reply.result);
		waiting.delete(reply.id);
	};
	return {
		send: (method, params) =>
			new Promise((resolve) => {
				const id = next++;
				waiting.set(id, resolve);
				socket.send(JSON.stringify({ id, method, params }));
				setTimeout(() => waiting.has(id) && (waiting.delete(id), resolve(undefined)), 5000);
			}),
		close: () => socket.close(),
	};
}

// ---- real input for the test ----------------------------------------------------------
//
// The test drops `<name>.input` (a list of actions, JSON) next to the screenshot requests.
// The actions are sent to the VS Code window as real mouse and key events through the
// DevTools protocol (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`): the browser
// treats them as a person's input, routes them to the frame under the pointer or with the
// focus, and the editor in the webview gets them the way it gets a click and a key. The
// result goes to `<name>.done`.
//
// Actions: { click: offset } puts the pointer on that character of the Strudel editor in
// front and clicks; { type: "text" } presses a key per character; { insert: "text" } puts it in as one input, as an
// input method does; { paste: "text" } pastes it; { key: "Enter" } and
// { key: "z", ctrl: true }; { wait: ms }.

const KEYS = {
	Enter: { code: 'Enter', keyCode: 13, text: '\r' },
	Backspace: { code: 'Backspace', keyCode: 8 },
	ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
	ArrowRight: { code: 'ArrowRight', keyCode: 39 },
	ArrowUp: { code: 'ArrowUp', keyCode: 38 },
	ArrowDown: { code: 'ArrowDown', keyCode: 40 },
	Home: { code: 'Home', keyCode: 36 },
	End: { code: 'End', keyCode: 35 },
	Escape: { code: 'Escape', keyCode: 27 },
	Delete: { code: 'Delete', keyCode: 46 },
	Tab: { code: 'Tab', keyCode: 9 },
};

/** DevTools' modifier bits: Alt 1, Ctrl 2, Meta 4, Shift 8. */
const modifiersOf = (action) => (action.alt ? 1 : 0) | (action.ctrl ? 2 : 0) | (action.shift ? 8 : 0);

/** One key, down and up, to the window: it goes where the focus is. */
async function sendKey(workbench, name, modifiers = 0) {
	const known = KEYS[name] ?? { code: `Key${name.toUpperCase()}`, keyCode: name.toUpperCase().charCodeAt(0) };
	const base = { key: name, code: known.code, windowsVirtualKeyCode: known.keyCode, modifiers };
	const typed = known.text && !(modifiers & 2);
	await workbench.send('Input.dispatchKeyEvent', { type: typed ? 'keyDown' : 'rawKeyDown', ...base, ...(typed ? { text: known.text } : {}) });
	await workbench.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** A key per character, to the window: they go where the focus is. */
async function sendText(workbench, text, delay = 0) {
	for (const char of text) {
		await workbench.send('Input.dispatchKeyEvent', { type: 'keyDown', key: char, text: char, unmodifiedText: char });
		await workbench.send('Input.dispatchKeyEvent', { type: 'keyUp', key: char });
		if (delay) await new Promise((done) => setTimeout(done, delay));
	}
}

/**
 * The test hook of our page. The DevTools target of a webview is VS Code's outer page; ours
 * is the frame inside it (same origin, so not a target of its own).
 */
const HOOK = `(() => { for (const w of [window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })]) if (w && w.__strdltnTest) return w.__strdltnTest; })()`;
/** Where that frame sits in the outer page. */
const HOOK_FRAME = `(() => { const f = [...document.querySelectorAll('iframe')].find((f) => { try { return f.contentWindow.__strdltnTest } catch { return false } }); const r = f ? f.getBoundingClientRect() : { left: 0, top: 0 }; return { left: r.left, top: r.top } })()`;

const evaluate = async (session, expression) => (await session.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value;

/** The webview of the Strudel editor that is shown, and where its frame sits in the window. */
async function strudelEditorFrame(targets, workbench, match) {
	for (const target of targets) {
		if (!target.url.startsWith('vscode-webview://') || !target.webSocketDebuggerUrl) continue;
		const session = await cdpSession(target.webSocketDebuggerUrl).catch(() => undefined);
		if (!session) continue;
		const facts = await evaluate(
			session,
			`(() => { const t = ${HOOK}; return t && t.mode() === 'editor' && t.text().includes(${JSON.stringify(match)}) ? { width: innerWidth, height: innerHeight, inner: ${HOOK_FRAME} } : null })()`,
		);
		if (!facts) {
			session.close();
			continue;
		}
		// The frame in the window with the same size as this page. A webview is an iframe
		// over the editor area, and the page inside fills it.
		const box = await evaluate(
			workbench,
			`(() => { const f = [...document.querySelectorAll('iframe')].map((i) => i.getBoundingClientRect()).find((r) => r.top < innerHeight && r.left < innerWidth && Math.abs(r.width - ${facts.width}) < 2 && Math.abs(r.height - ${facts.height}) < 2); return f && { left: f.left, top: f.top } })()`,
		);
		if (box) return { session, box: { left: box.left + facts.inner.left, top: box.top + facts.inner.top } };
		session.close();
	}
	return undefined;
}

async function runInputs(targets) {
	const requests = readdirSync(shots).filter((file) => file.endsWith('.input'));
	if (!requests.length) return;
	const page = targets.find((target) => target.type === 'page' && target.url.startsWith('vscode-file://'));
	if (!page?.webSocketDebuggerUrl) return;
	const workbench = await cdpSession(page.webSocketDebuggerUrl);
	for (const request of requests) {
		const file = join(shots, request);
		// `match`: text the editor holds. Every open Strudel editor is a webview, and one kept in
		// the background still says it is visible, so the text tells them apart.
		const { match, actions } = JSON.parse(readFileSync(file, 'utf8'));
		rmSync(file, { force: true });
		const log = [];
		const frame = await strudelEditorFrame(targets, workbench, match);
		if (!frame) {
			answer(file.replace(/\.input$/, '.done'), { error: 'no Strudel editor in front' });
			continue;
		}
		const key = (name, ctrl = false) => sendKey(workbench, name, ctrl ? 2 : 0);
		for (const action of actions) {
			if ('click' in action) {
				await evaluate(frame.session, `${HOOK}.reveal(${action.click})`);
				// The editor scrolls on its next frames and reports nothing: the coordinates are read after.
				await new Promise((done) => setTimeout(done, 150));
				const at = await evaluate(frame.session, `${HOOK}.coords(${action.click})`);
				if (!at) {
					log.push({ click: action.click, error: 'not on screen' });
					continue;
				}
				const before = await evaluate(frame.session, `${HOOK}.posAt(${at.x}, ${at.y})`);
				await evaluate(frame.session, `${HOOK}.measure()`);
				const measured = await evaluate(frame.session, `(() => { const t = ${HOOK}; const c = t.coords(${action.click}); return { coords: c, pos: c && t.posAt(c.x, c.y).pos, geometry: t.geometry(${action.click}) } })()`);
				const x = frame.box.left + at.x;
				const y = frame.box.top + at.y;
				await workbench.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
				await workbench.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
				await workbench.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
				await new Promise((done) => setTimeout(done, 100));
				log.push({ click: action.click, measured, geometry: await evaluate(frame.session, `${HOOK}.geometry(${action.click})`), at, before, after: await evaluate(frame.session, `${HOOK}.coords(${action.click})`), head: await evaluate(frame.session, `${HOOK}.head()`), focused: await evaluate(frame.session, `${HOOK}.focused()`) });
			} else if ('type' in action) {
				await sendText(workbench, action.type, action.delay);
			} else if ('insert' in action) {
				await workbench.send('Input.insertText', { text: action.insert });
			} else if ('paste' in action) {
				// The page's own paste event with its own data: the person's clipboard is not touched.
				await evaluate(frame.session, `${HOOK}.paste(${JSON.stringify(action.paste)})`);
			} else if ('key' in action) {
				await key(action.key, action.ctrl);
			} else if ('wait' in action) {
				await new Promise((done) => setTimeout(done, action.wait));
			}
		}
		// The editor applies a key and its completion on later frames; what it holds is read after them.
		await new Promise((done) => setTimeout(done, 300));
		const text = await evaluate(frame.session, `${HOOK}.text()`);
		const head = await evaluate(frame.session, `${HOOK}.head()`);
		frame.session.close();
		answer(file.replace(/\.input$/, '.done'), { log, text, head });
	}
	workbench.close();
}

// ---- real mouse gestures on any webview element -----------------------------------------
//
// The test drops `<name>.gesture` = { selector, nth?, actions, read? } (src/test/m0/gesture.ts). The runner finds the
// first webview whose page has a visible element for the selector, maps its middle into the window and sends real
// input there. Actions: { click, dx?, dy?, ctrl?, shift?, alt? }, { dblclick, dx?, dy? }, { rightclick },
// { drag: up, dx?, hold?, fromX?, shift?, ctrl? } (pixels up and right, after `hold` ms, from `fromX` right of the middle), { wheel: dy, dx?, ctrl?, shift? }, { hover },
// { key: 'Escape', ctrl?, shift? } (to the focus), { drop: files } (page-drop.mjs), { wait: ms }. The answer `<name>.gestured` holds where it pressed,
// the element's text after, and `read`: for each element of `read.selector` (the gesture's selector by default; the
// first one only unless `read.all`), its box, classes, text and the computed styles of `read.styles`.

/** The document of our page inside a webview's DevTools target: the frame inside VS Code's outer page. */
const INNER = `(() => { const f = document.querySelector('iframe'); try { return f ? f.contentDocument : document } catch { return null } })()`;

/**
 * The element `nth` of `selector` in a webview, scrolled into view, and its middle in the window; or undefined. With
 * `wanted` (a target id from an earlier answer) that webview only; a view of the panel that is not in front is an iframe
 * of the same size parked outside the window (VS Code 1.151), so only a frame inside the window counts; for a read again (`readOnly`) the element need not be there.
 */
async function gestureTarget(targets, workbench, selector, nth, wanted, readOnly) {
	if (wanted && readOnly) {
		const target = targets.find((t) => t.id === wanted && t.webSocketDebuggerUrl);
		const session = target && (await cdpSession(target.webSocketDebuggerUrl).catch(() => undefined));
		return session ? { session, id: target.id, x: 0, y: 0 } : undefined;
	}
	for (const target of targets) {
		if (!target.url.startsWith('vscode-webview://') || !target.webSocketDebuggerUrl || (wanted && target.id !== wanted)) continue;
		const session = await cdpSession(target.webSocketDebuggerUrl).catch(() => undefined);
		if (!session) continue;
		const facts = await evaluate(session, `(() => { const d = ${INNER}; const e = d && d.querySelectorAll(${JSON.stringify(selector)})[${nth}]; if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); const f = document.querySelector('iframe'); const o = f ? f.getBoundingClientRect() : { left: 0, top: 0 }; return { x: r.left + r.width / 2 + o.left, y: r.top + r.height / 2 + o.top, width: innerWidth, height: innerHeight, visible: r.width > 0 && r.height > 0 } })()`);
		const box = facts?.visible && (await evaluate(workbench, `(() => { const f = [...document.querySelectorAll('iframe')].map((i) => i.getBoundingClientRect()).find((r) => r.width > 0 && r.top < innerHeight && r.left < innerWidth && r.bottom > 0 && r.right > 0 && Math.abs(r.width - ${facts.width}) < 2 && Math.abs(r.height - ${facts.height}) < 2); return f && { left: f.left, top: f.top } })()`));
		if (box) return { session, id: target.id, x: box.left + facts.x, y: box.top + facts.y };
		session.close();
	}
	return undefined;
}

/** One action of a gesture at (x, y) of the window. */
async function gestureAction(workbench, x, y, action) {
	const mouse = (type, extra = {}) => workbench.send('Input.dispatchMouseEvent', { type, x, y, modifiers: modifiersOf(action), ...extra });
	const pause = (ms) => new Promise((done) => setTimeout(done, ms));
	if ('drag' in action) {
		// A drag of the browser's own (selected text, an image) would hand the mouse to Windows and wait there: it is
		// caught instead, and cancelled at the end.
		await workbench.send('Input.setInterceptDrags', { enabled: true });
		const from = { x: x + (action.fromX ?? 0) };
		await mouse('mouseMoved', from);
		await mouse('mousePressed', { ...from, button: 'left', clickCount: 1 });
		if (action.hold) await pause(action.hold);
		for (let i = 1; i <= 10; i++) {
			await mouse('mouseMoved', { x: from.x + ((action.dx ?? 0) * i) / 10, y: y - (action.drag * i) / 10, button: 'left', buttons: 1 });
			await pause(20);
		}
		await mouse('mouseReleased', { x: from.x + (action.dx ?? 0), y: y - action.drag, button: 'left', clickCount: 1 });
		await workbench.send('Input.setInterceptDrags', { enabled: false });
	} else if ('wheel' in action) {
		await mouse('mouseWheel', { deltaX: action.dx ?? 0, deltaY: action.wheel });
	} else if ('dblclick' in action || 'click' in action) {
		const at = { x: x + (action.dx ?? 0), y: y + (action.dy ?? 0) };
		await mouse('mouseMoved', at);
		for (const clickCount of 'dblclick' in action ? [1, 2] : [1]) {
			await mouse('mousePressed', { ...at, button: 'left', clickCount });
			await mouse('mouseReleased', { ...at, button: 'left', clickCount });
		}
	} else if ('rightclick' in action) {
		await mouse('mouseMoved');
		await mouse('mousePressed', { button: 'right', clickCount: 1 });
		await mouse('mouseReleased', { button: 'right', clickCount: 1 });
	} else if ('hover' in action) {
		await mouse('mouseMoved');
	} else if ('type' in action) {
		await sendText(workbench, action.type);
	} else if ('key' in action) {
		await sendKey(workbench, action.key, modifiersOf(action));
	} else if ('wait' in action) await pause(action.wait);
	// A frame or two for the page to handle the input before the next action: a menu opens before its Escape.
	await pause(120);
}

/** What the elements of `read` look like now: box, classes, text and the computed styles asked for. */
const readScript = (selector, nth, read = {}) => `(() => {
	const d = ${INNER};
	const all = [...(d ? d.querySelectorAll(${JSON.stringify(read.selector ?? selector)}) : [])];
	const picked = ${read.all ? 'all' : `all.slice(${read.selector ? 0 : nth}, ${read.selector ? 1 : nth + 1})`};
	return { count: all.length, elements: picked.map((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return { rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, classes: [...e.classList], text: (e.textContent ?? '').trim().slice(0, 200), ...(e.tagName === 'CANVAS' && e.width && e.height ? { painted: e.getContext('2d')?.getImageData(0, 0, e.width, e.height).data.some((v, i) => i % 4 === 3 && v > 0) } : {}), styles: Object.fromEntries(${JSON.stringify(read.styles ?? [])}.map((name) => [name, s.getPropertyValue(name)])) }; }) };
})()`;

async function runGestures(targets) {
	const requests = readdirSync(shots).filter((file) => file.endsWith('.gesture'));
	if (!requests.length) return;
	const page = targets.find((target) => target.type === 'page' && target.url.startsWith('vscode-file://'));
	if (!page?.webSocketDebuggerUrl) return;
	const workbench = await cdpSession(page.webSocketDebuggerUrl);
	for (const request of requests) {
		const file = join(shots, request);
		const { selector, nth = 0, actions = [], read, target } = JSON.parse(readFileSync(file, 'utf8'));
		rmSync(file, { force: true });
		const found = await gestureTarget(targets, workbench, selector, nth, target, !actions.length);
		if (!found) {
			answer(file.replace(/\.gesture$/, '.gestured'), { error: target ? 'the page is gone' : `no visible ${selector}` });
			continue;
		}
		for (const action of actions) await ('drop' in action ? evaluate(found.session, dropScript(INNER, selector, nth, action.drop)) : gestureAction(workbench, found.x, found.y, action));
		const after = await evaluate(found.session, `(() => { const d = ${INNER}; const e = d && d.querySelectorAll(${JSON.stringify(selector)})[${nth}]; return e ? e.textContent : null })()`);
		const facts = await evaluate(found.session, readScript(selector, nth, read));
		found.session.close();
		answer(file.replace(/\.gesture$/, '.gestured'), { x: found.x, y: found.y, after, read: facts, target: found.id });
	}
	workbench.close();
}

// The window at 1920x1200 (16:10, as the pictures in the docs). The default window of 1440x900
// left the bottom panel too low for the Mixer, which scrolled in every picture.
// DevTools' Browser.setWindowBounds does
// nothing in VS Code's Electron (measured: no bounds came back and the pictures stayed
// 1440x900). On Windows the window is moved with SetWindowPos instead; elsewhere it keeps its size.
const WINDOW = { width: 1920, height: 1200 };
let sized = false;
async function sizeWindow(targets) {
	if (sized || !targets.some((target) => target.type === 'page' && target.url.startsWith('vscode-file://'))) return;
	sized = true;
	if (process.platform !== 'win32') return;
	const script = [
		'Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public class W { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }\'',
		'[W]::SetProcessDPIAware() | Out-Null',
		`$h = (Get-Process -Id ${child.pid}).MainWindowHandle`,
		'[W]::ShowWindow($h, 9) | Out-Null',
		`[W]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, ${WINDOW.width}, ${WINDOW.height}, 4)`,
	].join('; ');
	try {
		const out = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
		console.log(`test: window ${WINDOW.width}x${WINDOW.height}: ${out}`);
	} catch (error) {
		console.log(`test: window not resized: ${error.message}`);
	}
}

/**
 * The checks of the run (src/test/m0/checks.ts), one line each, by its id, and the counts.
 * A failed check that is not in scripts/known-failures.mjs makes the run exit with 1.
 */
function printChecks(result) {
	const checks = Array.isArray(result.checks) ? result.checks : [];
	const cell = (value) => (value === undefined ? 'undefined' : JSON.stringify(value)).slice(0, 80);
	console.log('\nchecks:');
	for (const check of checks) {
		const detail = check.ok ? '' : `  got ${cell(check.actual)}, want ${cell(check.expected)}`;
		console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${String(check.id).padEnd(6)} ${check.label}${detail}`);
	}
	const failed = checks.filter((check) => !check.ok);
	const ids = new Set(checks.map((check) => check.id));
	const failedIds = new Set(failed.map((check) => check.id));
	console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed; ${ids.size - failedIds.size} of ${ids.size} ids all passed.${failedIds.size ? ` Failed: ${[...failedIds].join(', ')}` : ''}`);
	const known = [...failedIds].filter((id) => Object.hasOwn(KNOWN_FAILURES, String(id)));
	if (known.length) console.log(`known failures, not counted: ${known.join(', ')}`);
	if (result.errors) console.log(`steps that threw: ${Object.keys(result.errors).join(', ')}`);
	const seconds = Object.entries(result.stepSeconds ?? {}).sort((a, b) => b[1] - a[1]);
	if (seconds.length) console.log(`step seconds (${seconds.reduce((sum, [, s]) => sum + s, 0)} in all): ${seconds.map(([name, s]) => `${name} ${s}`).join(', ')}`);
}

let running = true;
const listTargets = async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
// The test's requests (pictures, input, gestures) are looked for often: the test waits for each answer, and a gesture
// answered late is time lost on every one of them. A look is one directory read; the targets are fetched only when
// something is asked.
(async () => {
	while (running) {
		try {
			if (readdirSync(shots).some((file) => /\.(request|input|gesture)$/.test(file))) {
				const targets = await listTargets();
				await takeRequestedShots(targets);
				await runInputs(targets);
				await runGestures(targets);
			}
		} catch {
			// VS Code is still starting, or already gone.
		}
		await new Promise((done) => setTimeout(done, 30));
	}
})();
// The window size and the audio overlay: each look opens a socket per webview, so less often.
(async () => {
	while (running) {
		try {
			const targets = await listTargets();
			await sizeWindow(targets);
			for (const target of targets) {
				if (!target.url.startsWith('vscode-webview://') || !target.webSocketDebuggerUrl) continue;
				// Look first without a gesture. An evaluation with userGesture gives the
				// page user activation even when it clicks nothing, and that would hide
				// whether a click was needed at all.
				if ((await evaluateIn(target.webSocketDebuggerUrl, overlayScript(false), false)) !== 'visible') continue;
				await evaluateIn(target.webSocketDebuggerUrl, overlayScript(true), true);
				console.log('test: clicked the audio overlay');
			}
		} catch {
			// VS Code is still starting, or already gone.
		}
		await new Promise((done) => setTimeout(done, 400));
	}
})();

const child = spawn(executable, args, { env, stdio: 'inherit' });
// A guard for a window that hangs: each step has its own limit (src/test/m0.ts), the full run with every example
// played is well inside this.
const timeout = setTimeout(() => child.kill(), (stepFile ? 6 * 60 : 30) * 60 * 1000);
let reported = false;
/** Prints the result and ends the run. */
function report(code) {
	if (reported) return;
	reported = true;
	running = false;
	clearTimeout(timeout);
	console.log(existsSync(out) ? readFileSync(out, 'utf8') : 'no result file was written');
	const result = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : undefined;
	if (result) printChecks(result);
	try {
		rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
	} catch {
		// VS Code can still hold a file for a moment. The folder is in the temp directory.
	}
	process.exit(code || (!result || runFailed(result) ? 1 : 0));
}
child.on('exit', (code) => report(code ?? 1));

// VS Code sometimes takes more than a minute to close, after the test wrote its last result (measured on a loaded
// Windows PC). The result is complete then: the window gets a moment to close by itself, is ended, and the run reports.
const CLOSE_MS = 8000;
const closing = setInterval(() => {
	if (!existsSync(out) || Date.now() - statSync(out).mtimeMs < CLOSE_MS) return;
	try {
		if (!JSON.parse(readFileSync(out, 'utf8')).ended) return;
	} catch {
		// Half written: the next look reads it whole.
		return;
	}
	clearInterval(closing);
	console.log('test: the window did not close by itself, ended');
	if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000 });
	else child.kill('SIGKILL');
	report(0);
}, 1000);
