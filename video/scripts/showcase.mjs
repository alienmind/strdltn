// Captures the showcase: one continuous take of demo.strudel from start to end, picture and sound together, as
// the knobs moved during the take change the sound (doc/VIDEO.md, "Showcase").
//
//   node scripts/showcase.mjs
//
// The runner (this file) records the VS Code window's repaints, makes the real clicks of the opening (the
// [str]dltn icon, Songs, the demo, Play) and logs where the cursor goes, and takes the song from the engine's
// test hook (`record` in src/webview/main.ts) from the moment Play is clicked. The driver (showcase-driver.cjs)
// runs inside the VS Code window and plays the arrangement: what the editor and the Mixer show per section, and
// the knobs, sent as MIDI through a loopback port. They talk through files in a signal folder.
// Writes tmp/showcase/frames/*.jpg, tmp/showcase/song.wav and tmp/showcase/manifest.json.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stableCopy } from './workspace.mjs';

const video = resolve(import.meta.dirname, '..');
const repo = resolve(video, '..');
// A copy of music/ with every song as committed (workspace.mjs): the take neither plays nor writes the maintainer's edits.
const ws = stableCopy(repo, 'showcase');
const out = join(repo, 'tmp', 'showcase');
const FPS = 30;
// The size the page is laid out at, whatever the screen. 2560x1440 showed everything but the page sent too few
// pictures where it is busy (5 to 13 a second in the BUILD), so 1920x1080, with the panel at 57% of the height so
// the cables still show (the maintainer, 2026-11-22). SIZE=2560x1440 for another.
const [W, H] = (process.env.SIZE ?? '1920x1200').split('x').map(Number);
// The song of the take: the demo without its explanatory comments (the maintainer, 2026-11-22). SONG=... for another.
const SONG = process.env.SONG ?? 'sea_of_souls.strudel';

const exe = process.env.VSCODE_EXE ?? join(repo, '.vscode-test', readdirSync(join(repo, '.vscode-test')).find((d) => d.startsWith('vscode-win32')), 'Code.exe');
const profile = mkdtempSync(join(tmpdir(), 'showcase-'));
const signals = join(profile, 'signals');
mkdirSync(signals, { recursive: true });
mkdirSync(join(profile, 'user', 'User'), { recursive: true });
writeFileSync(
	join(profile, 'user', 'User', 'settings.json'),
	JSON.stringify({
		'workbench.startupEditor': 'none',
		'workbench.secondarySideBar.defaultVisibility': 'hidden',
		'chat.commandCenter.enabled': false,
		'git.openRepositoryInParentFolders': 'never',
		'window.zoomLevel': 0,
		'workbench.colorTheme': 'Default Dark Modern',
		'workbench.tips.enabled': false,
		'window.commandCenter': false,
		'editor.minimap.enabled': false,
		'strdltn.midi.debug': false,
	}),
);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const env = Object.fromEntries(Object.entries(process.env).filter(([n]) => !/^(ELECTRON_|VSCODE_)/.test(n)));
Object.assign(env, { SHOWCASE_SIGNALS: signals, SHOWCASE_WS: ws, SHOWCASE_SONG: SONG });
const PORT = 9346;
const child = spawn(exe, [
	`--remote-debugging-port=${PORT}`, '--mute-audio',
	`--extensionDevelopmentPath=${repo}`, `--extensionTestsPath=${join(video, 'scripts', 'showcase-driver.cjs')}`,
	`--user-data-dir=${join(profile, 'user')}`, `--extensions-dir=${join(profile, 'extensions')}`,
	'--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates', ws,
], { env, stdio: 'ignore' });


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = async () => { try { return await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { return []; } };

/** A DevTools connection kept open: calls by id, and events to a handler. */
async function session(url, onEvent = () => {}) {
	const s = new WebSocket(url);
	await new Promise((ok, no) => { s.onopen = ok; s.onerror = no; });
	let n = 1;
	const wait = new Map();
	s.onmessage = (e) => {
		const m = JSON.parse(e.data);
		if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else onEvent(m);
	};
	const send = (method, params = {}) => new Promise((ok) => {
		const id = n++;
		wait.set(id, ok);
		s.send(JSON.stringify({ id, method, params }));
		setTimeout(() => wait.has(id) && (wait.delete(id), ok({ error: 'timeout' })), 30000);
	});
	const ev = async (expression, userGesture = false) => {
		const r = await send('Runtime.evaluate', { expression, userGesture, awaitPromise: true, returnByValue: true });
		return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description;
	};
	return { send, ev, close: () => s.close() };
}

const workbench = async () => (await targets()).find((t) => t.type === 'page' && t.url.startsWith('vscode-file://'));
const webviews = async () => (await targets()).filter((t) => t.url.includes('vscode-webview') && t.webSocketDebuggerUrl);
const HOOK = `(() => { for (const w of [window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })]) if (w && w.__strdltnTest) return w.__strdltnTest; })()`;

// The page laid out at W x H whatever the screen allows the window (the maintainer's screen gives 1440x900): a
// device metrics override, kept on a session that stays open for the whole take.
let emulation;

// The "Click to enable audio" layer, should the editor show it: clicked as the promo's capture does.
const OVERLAY = `(() => { for (const d of [document, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument } catch { return null } })]) { const o = d && d.getElementById('unlock'); if (o && o.classList.contains('visible')) { o.click(); return 'clicked'; } } return 'none'; })()`;
async function clickOverlay() {
	for (const t of await webviews()) {
		try {
			const s = await session(t.webSocketDebuggerUrl);
			await s.ev(OVERLAY, true);
			s.close();
		} catch {}
	}
}

// No scrollbars in the video (the maintainer): VS Code's own, and every webview's.
const HIDE_WORKBENCH = `(() => { if (document.getElementById('showcase-css')) return; const s = document.createElement('style'); s.id = 'showcase-css'; s.textContent = '.monaco-scrollable-element > .scrollbar, .monaco-scrollable-element > .shadow { display: none !important; }'; document.head.appendChild(s); })()`;

/** Takes "[Extension Development Host]" out of the title bar, now and while the take runs (decision 11: no dev-host text in pictures). */
const UNTITLE = `(() => { const fix = () => { const w = document.createTreeWalker(document.querySelector('.part.titlebar') ?? document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes('[Extension Development Host]')) n.nodeValue = n.nodeValue.split('[Extension Development Host]').join('').replace(/^[\s-]+/, ''); }; fix(); if (!window.__untitle) window.__untitle = setInterval(fix, 500); })()`;
const HIDE_PAGE = `(() => { for (const d of [document, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument } catch { return null } })]) { if (!d || !d.head || d.getElementById('showcase-css')) continue; const s = d.createElement('style'); s.id = 'showcase-css'; s.textContent = '::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; } * { scrollbar-width: none !important; }'; d.head.appendChild(s); } })()`;
async function hideScrollbars() {
	await emulation?.ev(HIDE_WORKBENCH);
	await emulation?.ev(UNTITLE);
	for (const t of await webviews()) {
		try {
			const s = await session(t.webSocketDebuggerUrl);
			await s.ev(HIDE_PAGE);
			s.close();
		} catch {}
	}
}

// The real window at the size of the take, with Windows' SetWindowPos: DevTools' Browser.setWindowBounds does
// nothing in VS Code's Electron (measured 2026-11-29), and a page laid out larger than its window cut the Faders
// view at the bottom (the maintainer, 2026-11-29). The take is the window's client area, grabbed from the screen.
/** Whether the Windows session is locked: then the screen grab records black (a take on 2026-11-29 came out black). */
function locked() {
	if (process.platform !== 'win32') return false;
	try {
		return execFileSync('powershell', ['-NoProfile', '-Command', '[bool](Get-Process -Name LogonUI -ErrorAction SilentlyContinue)'], { encoding: 'utf8' }).trim() === 'True';
	} catch {
		return false;
	}
}

async function size() {
	if (process.platform !== 'win32') return null;
	const script = [
		`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct RECT { public int L, T, R, B; } public struct PT { public int X, Y; } public class W { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref PT p); }'`,
		'[W]::SetProcessDPIAware() | Out-Null',
		`$h = (Get-Process -Id ${child.pid}).MainWindowHandle`,
		'[W]::ShowWindow($h, 9) | Out-Null',
		// Topmost (-1) for the take: the screen grabber records the desktop, so nothing may cover the window.
		`[W]::SetWindowPos($h, [IntPtr](-1), 0, 0, ${W + 16}, ${H + 8}, 0x40) | Out-Null`,
		'[W]::SetForegroundWindow($h) | Out-Null',
		'Start-Sleep -Milliseconds 500',
		'$r = New-Object RECT; [W]::GetClientRect($h, [ref]$r) | Out-Null',
		'$p = New-Object PT; [W]::ClientToScreen($h, [ref]$p) | Out-Null',
		'"$($p.X) $($p.Y) $($r.R) $($r.B)"',
	].join('; ');
	try {
		const [x, y, w, h] = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
		console.log(`[window] client area ${w}x${h} at ${x},${y}`);
		return { x, y, w, h };
	} catch (error) {
		console.log(`[window] not resized: ${error.message}`);
		return null;
	}
}

/**
 * Where an element of a webview is in the window. A webview is an iframe in the workbench (found by the id in its
 * address), and holds an inner frame with the page; `find` runs in that page and returns a rect in it.
 */
async function inWebview(find, wb) {
	for (const t of await webviews()) {
		const id = new URL(t.url).searchParams.get('id');
		const s = await session(t.webSocketDebuggerUrl);
		const inner = await s.ev(`(() => {
			const frame = document.querySelector('iframe');
			const doc = frame ? frame.contentDocument : document;
			if (!doc) return null;
			const r = (${find})(doc);
			if (!r) return null;
			const f = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
			return { x: f.left + r.left + r.width / 2, y: f.top + r.top + r.height / 2 };
		})()`);
		s.close();
		if (!inner) continue;
		const outer = await wb.ev(`(() => { const f = [...document.querySelectorAll('iframe')].find((f) => f.src.includes(${JSON.stringify(id)})); if (!f) return null; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
		if (outer) return { x: outer.x + inner.x, y: outer.y + inner.y };
	}
	return null;
}

const rectOf = (selector, text) => `(doc) => { const el = [...doc.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${text ? `e.textContent.trim().startsWith(${JSON.stringify(text)})` : 'true'}); return el ? el.getBoundingClientRect() : null; }`;

// The cursor: where it is, and every move and click with its time, for the composition to draw.
const cursor = { x: 960, y: 700 };
const cursorLog = [];
async function moveAndClick(wb, to, { double = false } = {}) {
	const from = { ...cursor };
	const ms = 700;
	cursorLog.push({ t: Date.now() / 1000, x: from.x, y: from.y, kind: 'from' });
	cursorLog.push({ t: Date.now() / 1000 + ms / 1000, x: to.x, y: to.y, kind: 'to' });
	await sleep(ms);
	Object.assign(cursor, to);
	// A double click with a person's gaps between the presses: sent back to back it was taken for one click once.
	for (const [type, clickCount, pause] of [['mouseMoved', 0, 30], ['mousePressed', 1, 60], ['mouseReleased', 1, 90], ...(double ? [['mousePressed', 2, 60], ['mouseReleased', 2, 0]] : [])]) {
		await wb.send('Input.dispatchMouseEvent', { type, x: to.x, y: to.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount });
		await sleep(pause);
	}
	cursorLog.push({ t: Date.now() / 1000, x: to.x, y: to.y, kind: double ? 'double' : 'click' });
	await sleep(250);
}

// Typing as a person does (the maintainer, 2026-11-22: "a normal human pace with some micro errors and delays"):
// 70 to 220 ms a key, longer after punctuation and spaces, a pause now and then to think, and about one key in
// twenty-five a neighbour on the keyboard, noticed, deleted and typed again.
const NEIGHBOURS = { a: 'sq', s: 'ad', d: 'sf', f: 'dg', l: 'k;', o: 'ip', i: 'uo', e: 'wr', r: 'et', t: 'ry', n: 'bm', c: 'xv', j: 'hk' };
const rand = (a, b) => a + Math.random() * (b - a);
async function key(wb, k) {
	const codes = { End: 35, Home: 36, Enter: 13, Backspace: 8 };
	const params = { key: k, code: k, windowsVirtualKeyCode: codes[k], nativeVirtualKeyCode: codes[k] };
	// CodeMirror acts on the key-down (Enter, Backspace, End); a `char` event too would type a second line break.
	await wb.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...params });
	await wb.send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}
async function type(wb, text) {
	for (const ch of text) {
		const typo = NEIGHBOURS[ch] && Math.random() < 0.04;
		if (typo) {
			await wb.send('Input.insertText', { text: NEIGHBOURS[ch][Math.floor(Math.random() * NEIGHBOURS[ch].length)] });
			await sleep(rand(250, 550));
			await key(wb, 'Backspace');
			await sleep(rand(120, 260));
		}
		if (ch === '\n') await key(wb, 'Enter');
		else await wb.send('Input.insertText', { text: ch });
		// The maintainer asked for slightly faster than a first take's 70 to 220 ms.
		let wait = rand(45, 140);
		if (/[ (,.]/.test(ch)) wait += rand(20, 100);
		if (Math.random() < 0.04) wait += rand(250, 600);
		await sleep(wait);
	}
}
async function ctrlEnter(wb) {
	const params = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers: 2 };
	await wb.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...params });
	await wb.send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}

/**
 * The camera's wishes, for the composition: at time t, show this part of the window. `full` is the whole window;
 * `editor`, `panel` and `sidebar` are VS Code's parts; `line` is a line of code that holds `text`, with air around it.
 */
const zoomLog = [];
async function zoom(wb, body) {
	let rect = null;
	if (body.region === 'line') {
		const at = await inWebview(`(doc) => { const l = [...doc.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(${JSON.stringify(body.text)})); return l ? l.getBoundingClientRect() : null; }`, wb);
		// `at` is the middle of the line's box, which spans the whole editor: the zoom starts where the code
		// starts, just right of the side bar and the gutter, or it cut the start of the line off.
		if (at) rect = { x: 360, y: at.y - 170, w: 900, h: 340 };
	} else if (body.region !== 'full') {
		const selector = { editor: '.part.editor', panel: '.part.panel', sidebar: '.part.sidebar' }[body.region];
		rect = await wb.ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
	}
	zoomLog.push({ t: Date.now() / 1000, rect });
}

let recording = null;
let audioStart = 0;
/** Where the window's client area is on the screen, for the grabber. */
let state_area = null;

/**
 * The take is the screen itself: ffmpeg's gdigrab records the window's client area at a steady 30 fps, encoded on
 * x264 at its fastest preset and a near-lossless quality (CRF 16). NVENC was tried first and fails to open on this
 * machine (`Could not open encoder`, 2026-11-29); x264 ultrafast keeps 30 fps on a 1920x1200 grab (measured). The screencast of DevTools,
 * used before, sends a picture only when the page repaints: under load the take froze for up to 400 ms at a time
 * (58 freezes of 133 ms or more in a take on 2026-11-29), and its JPEGs at quality 70 were soft.
 */
const FFMPEG = (() => {
	const base = join(video, 'node_modules', '.pnpm');
	const dir = readdirSync(base).find((d) => d.startsWith('@remotion+compositor-win32-x64'));
	return dir ? join(base, dir, 'node_modules', '@remotion', dir.replace('@remotion+', '').replace(/@.*$/, ''), 'ffmpeg.exe') : 'ffmpeg';
})();
let grabber = null;
async function startScreencast() {
	const area = state_area;
	const take = join(out, 'take.mp4');
	const args = ['-hide_banner', '-y', '-f', 'gdigrab', '-framerate', String(FPS), '-draw_mouse', '0'];
	if (area) args.push('-offset_x', String(area.x), '-offset_y', String(area.y), '-video_size', `${area.w}x${area.h}`);
	args.push('-i', 'desktop', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', take);
	grabber = spawn(FFMPEG, args, { stdio: ['pipe', 'ignore', 'pipe'] });
	let log = '';
	const started = new Promise((resolve) => {
		grabber.stderr.on('data', (chunk) => {
			log += chunk.toString();
			// gdigrab stamps its first frame with the wall clock: the time the take's frame 0 shows.
			const start = /start: ([\d.]+)/.exec(log);
			if (start) resolve(Number(start[1]));
		});
		setTimeout(() => resolve(Date.now() / 1000), 5000);
	});
	const startedAt = await started;
	console.log(`[take] grabbing ${area ? `${area.w}x${area.h}` : 'the desktop'} with ${FFMPEG.split(/[\\/]/).pop()}, frame 0 at ${startedAt.toFixed(3)}`);
	return {
		startedAt,
		stop: () =>
			new Promise((resolve) => {
				grabber.on('exit', resolve);
				grabber.stdin.write('q');
				setTimeout(() => (grabber.kill(), resolve()), 15000);
			}),
		log: () => log,
	};
}

/** The engine page that plays the song: the webview whose hook's text is the song's. */
async function engine() {
	const head = readFileSync(join(ws, SONG), 'utf8').split('\n')[0];
	for (const t of await webviews()) {
		const s = await session(t.webSocketDebuggerUrl);
		const text = await s.ev(`(() => { const h = ${HOOK}; return h ? h.text().split('\\n')[0] : null })()`);
		if (text === head) return s;
		s.close();
	}
	return null;
}

/** The panel's top edge: 43% of the height, so the panel holds the Mixer's strips and its cables. */
const PANEL_TOP = Math.round(H * 0.43);

/** The bottom panel to about half the window, by its edge, as a person drags it: the Mixer shows whole. */
async function tallPanel(wb) {
	const panel = await wb.ev(`(() => { const p = document.querySelector('.part.panel'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top }; })()`);
	if (!panel) return;
	const y = panel.top - 2;
	await wb.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panel.x, y, button: 'none' });
	await wb.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: panel.x, y, button: 'left', clickCount: 1 });
	for (let i = 1; i <= 10; i++) {
		await wb.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: panel.x, y: y + ((PANEL_TOP - y) * i) / 10, button: 'left' });
		await sleep(30);
	}
	await wb.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: panel.x, y: PANEL_TOP, button: 'left', clickCount: 1 });
	await sleep(500);
}

async function opening() {
	const target = await workbench();
	const wb = await session(target.webSocketDebuggerUrl);
	await tallPanel(wb);
	const cast = await startScreencast();
	const videoStart = cast.startedAt;
	// A short entry (the maintainer, 2026-11-29): the driver opened the song with the Library on screen, so the take
	// starts on the song, a click into the code (a page starts sound only after a click in it), and Play.
	await sleep(1200);
	const code = await inWebview(rectOf('.cm-content'), wb);
	if (code) await moveAndClick(wb, { x: code.x + 220, y: code.y + 140 });
	await sleep(700);
	const play = await inWebview(`(doc) => { const b = [...doc.querySelectorAll('button')].find((b) => /^play/i.test(b.title || '')); return b ? b.getBoundingClientRect() : null; }`, wb);
	if (play) await moveAndClick(wb, play);
	const e = await engine();
	for (let i = 0; e && i < 100 && !recording; i++) {
		const said = await e.ev(`${HOOK}.record.start()`);
		if (String(said).startsWith('recording')) {
			audioStart = Date.now() / 1000;
			recording = e;
			console.log('[song]', said);
		} else await sleep(50);
	}
	return { wb, cast, videoStart, found: { code: !!code, play: !!play, engine: !!e, recording: !!recording } };
}

let state;
process.on('unhandledRejection', (e) => console.log('[runner] error:', e?.stack ?? e));
try {
	// Wait for the window, size it, and for the driver to say the stage is set.
	while (!(await workbench())) await sleep(500);
	await sleep(2000);
	if (locked()) throw new Error('the screen is locked: the screen grab would record black. Unlock it and keep the take window visible, then run again.');
	state_area = await size();
	const lockWatch = setInterval(() => {
		if (locked()) console.log('[take] WARNING: the screen got locked, the picture from here on is black');
	}, 10000);
	process.on('exit', () => clearInterval(lockWatch));
	emulation = await session((await workbench()).webSocketDebuggerUrl);
	const hiding = setInterval(() => void hideScrollbars().then(clickOverlay), 1500);
	process.on('exit', () => clearInterval(hiding));
	while (!existsSync(join(signals, 'ready'))) await sleep(200);
	state = await opening();
	console.log('[opening]', JSON.stringify(state.found));
	writeFileSync(join(signals, 'playing'), String(audioStart));
	// The driver plays the arrangement and the knobs; it asks for clicks on knob buttons.
	while (!existsSync(join(signals, 'finished'))) {
		for (const want of readdirSync(signals).filter((f) => f.endsWith('.click'))) {
			const body = JSON.parse(readFileSync(join(signals, want), 'utf8'));
			rmSync(join(signals, want));
			// The C (MIDI Capture) button left of the line that holds `text`, in the Strudel editor's gutter (it was the knob
			// button, `.strdltn-knob`, before the M / S / C line actions).
			const at = await inWebview(`(doc) => {
				const line = [...doc.querySelectorAll('.cm-line')].find((l) => l.textContent.includes(${JSON.stringify(body.text)}));
				if (!line) return null;
				const y = line.getBoundingClientRect();
				const knob = [...doc.querySelectorAll('.strdltn-act-c')].find((k) => { const r = k.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - (y.top + y.height / 2)) < y.height / 2; });
				return knob ? knob.getBoundingClientRect() : null;
			}`, state.wb);
			if (at) await moveAndClick(state.wb, at);
			writeFileSync(join(signals, want.replace(/\.click$/, '.clicked')), at ? 'ok' : 'not found');
		}
		for (const want of readdirSync(signals).filter((f) => /\.(type|zoom|scroll)$/.test(f))) {
			const body = JSON.parse(readFileSync(join(signals, want), 'utf8'));
			rmSync(join(signals, want));
			if (want.endsWith('.zoom')) await zoom(state.wb, body);
			// A glide of the editor to a line, in the demo's page (its test hook's scrollTo).
			else if (want.endsWith('.scroll')) await recording?.ev(`${HOOK}.scrollTo(${JSON.stringify(body.text)}, ${body.ms ?? 3500})`);
			else {
				for (const k of body.before ?? []) await key(state.wb, k);
				await sleep(rand(300, 700));
				await type(state.wb, body.text);
				if (body.run) {
					await sleep(rand(400, 900));
					await ctrlEnter(state.wb);
				}
			}
			writeFileSync(join(signals, want + '.done'), 'ok');
		}
		await sleep(100);
	}
	if (existsSync(join(signals, 'error.txt'))) console.log('[driver]', readFileSync(join(signals, 'error.txt'), 'utf8'));
	if (existsSync(join(signals, 'driver.log'))) console.log(readFileSync(join(signals, 'driver.log'), 'utf8'));
} catch (error) {
	console.log('[runner] error:', error?.stack ?? error);
} finally {
	const videoEnd = Date.now() / 1000;
	if (state) await state.cast.stop();
	if (recording) {
		const { chunks, peak } = await recording.ev(`${HOOK}.record.stop()`);
		console.log(`[song] peak ${peak.toFixed(3)} of full scale (${(20 * Math.log10(peak)).toFixed(1)} dB), scaled to 0.95`);
		const parts = [];
		for (let i = 0; i < chunks; i++) {
			const part = await recording.ev(`${HOOK}.record.chunk(${i})`);
			if (typeof part !== 'string') throw new Error(`chunk ${i} of ${chunks} did not come: ${part}`);
			parts.push(Buffer.from(part, 'base64'));
		}
		writeFileSync(join(out, 'song.wav'), Buffer.concat(parts));
		recording.close();
		console.log('[song]', Math.round(Buffer.concat(parts).length / 1e6), 'MB');
	}
	writeFileSync(join(signals, 'collected'), '');
	if (state) {
		writeFileSync(
			join(out, 'manifest.json'),
			JSON.stringify({
				fps: FPS,
				video: 'take.mp4',
				durationInFrames: Math.round((videoEnd - state.videoStart) * FPS),
				frames: [],
				audioOffset: audioStart - state.videoStart,
				window: state_area ? { w: state_area.w, h: state_area.h } : await state.wb.ev('({ w: window.innerWidth, h: window.innerHeight })'),
				cursor: cursorLog.map((c) => ({ ...c, t: c.t - state.videoStart })),
				zoom: zoomLog.map((z) => ({ ...z, t: z.t - state.videoStart })),
			}),
		);
		console.log(`[take] ${((videoEnd - state.videoStart) / 60).toFixed(1)} min grabbed to take.mp4, audio from ${(audioStart - state.videoStart).toFixed(2)} s`);
		state.wb.close();
	}
	emulation?.close();
	await sleep(1500);
	child.kill();
	// Windows may still hold the profile's files a moment after the window closed; a leftover in %TEMP% is harmless.
	try {
		rmSync(profile, { recursive: true, force: true });
	} catch {}
}
// The screencast's timers would keep Node alive for ever: the take is done, so the runner ends here and
// `pnpm showcase` goes on to the render (it hung after every take before, 2026-11-29).
process.exit(0);
