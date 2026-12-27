// Captures the scenes of a recording (doc/VIDEO.md, "Recordings") from a VS Code window with the extension.
//
//   node scripts/capture.mjs                     the promo: the song bed and every scene
//   node scripts/capture.mjs promo song          only the promo's song bed
//   node scripts/capture.mjs promo scenes        only the promo's scenes
//   node scripts/capture.mjs daw 04-arrangement,09-midi   only these scenes
//   node scripts/capture.mjs promo 03-mixer      one scene
//   node scripts/capture.mjs walkthrough         every scene of the walkthrough, each with its own sound
//
// CAP_PICTURE: `screen` records the window from the screen (it has to be unlocked and the window in sight), `devtools`
// from the window's own repaints, which needs neither. Without it: the screen, or DevTools when the screen is locked.
//
// CAP_SLOW: how many times slower every clock runs during the take (slow.mjs), so a busy window still gives every picture.
//
// CAP_EXTENSION: the folder of the extension to load, instead of this repository. A copy of package.json, dist, media and
// syntaxes keeps a take safe from a build made while it runs (a build empties dist/).
//
// The runner (this file, outside VS Code) owns the picture, the pointer, the keys and the sound: it records the
// window's repaints, moves the real pointer along human paths (cursor.mjs) and logs them for the composition, types,
// and pulls the sound from the engine's test hook (`record` in src/webview/main.ts). The driver (driver.cjs, inside
// VS Code) owns the song and the extension: it sets each scene up through the extension's API, asks the runner for
// what must be seen (a click, a drag, a zoom) by files in a signal folder, and puts the song back after each scene.
//
// The window is real and 1920x1200 (SetWindowPos), the page laid out at the same size (a device metrics override),
// muted (--mute-audio: the graph still runs). The workspace is a copy of the template (strdltn-template/) under tmp/<recording>/ws, so the
// maintainer's songs are never written, and the profile is kept in tmp/video-profile so the sample packs, the
// firmwares and the hub's pictures stay warm from one run to the next.
// Writes tmp/<recording>/captures/<scene>/*.jpg, captures/manifest.json, audio/<scene>-<n>.wav, song/demo.wav.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { aimAt, path as movePath, rng, timing } from './cursor.mjs';
import { RECORDINGS } from './recordings.mjs';
import { repaints } from './repaints.mjs';
import { SHIM, slowMotion } from './slow.mjs';
import { stableCopy } from './workspace.mjs';

const video = resolve(import.meta.dirname, '..');
const repo = resolve(video, '..');
const RECORDING = RECORDINGS[process.argv[2]] ? process.argv[2] : 'promo';
const only = (RECORDINGS[process.argv[2]] ? process.argv[3] : process.argv[2]) ?? '';
// The walkthrough and the FM-1 video are one take: one screen grab and one sound from the first scene to the last,
// the song never restarted between scenes (the maintainer, 2026-11-29: the walkthrough's sound reset at every scene).
// The promo keeps a take per scene over its music bed.
const ONE_TAKE = RECORDING !== 'promo';
const assets = join(repo, 'tmp', RECORDING);
const config = JSON.parse(readFileSync(join(video, 'video.config.json'), 'utf8'));
const script = JSON.parse(readFileSync(join(video, RECORDINGS[RECORDING]), 'utf8'));
// The song the engine plays now: a scene of a one-take recording may open another (op `useSong`).
let song = script.song ?? config.song;
// A recording with no words has no voice.
const spoken = script.scenes.some((s) => s.voice);
const durations = spoken ? JSON.parse(readFileSync(join(assets, 'voice', config.voice, 'durations.json'), 'utf8')) : {};
// When each word is said, for the scenes with cues (cues.cjs); a voice made before words.json has none.
const wordsFile = join(assets, 'voice', config.voice, 'words.json');
const FPS = config.fps;
// `layout` of a script: a page of its own size with VS Code's zoom level, so what the composition enlarges stays sharp.
// The page answers in its zoomed pixels; `find` turns them into the page's, which the pointer and the camera use.
const LAYOUT = script.layout;
const ZOOM = 1.2 ** (LAYOUT?.zoomLevel ?? 0);
const zoomed = (box) => (box ? { x: box.x * ZOOM, y: box.y * ZOOM, w: box.w * ZOOM, h: box.h * ZOOM } : null);
const [W, H] = (process.env.SIZE ?? '1920x1200').split('x').map(Number);
// A scene lasts its line, plus the air before (the line starts 0.3 s in) and after.
const AIR = config.voiceDelay + 0.9;
const sceneSeconds = Object.fromEntries(script.scenes.map((s) => [s.id, Math.round(((durations[s.id] ?? 3) + AIR) * 100) / 100]));

// The end card's logo and the script, in the composition's public folder (OneTake in src/Root.tsx reads the script).
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, 'script.json'), JSON.stringify(script));
cpSync(join(repo, 'doc', 'logo.jpg'), join(assets, 'logo.jpg'));

// The workspace: a fresh copy of the template for each run, its pack cache kept. Outside tmp/<recording>, which is the
// composition's public folder and is copied whole for each render.
const ws = stableCopy(repo, RECORDING);
// Hydra off in the copy (never in the template): drawn behind the code in every scene, it hid the code, and the maintainer
// wants it at most briefly (2026-11-29). The block from `await initHydra` to its `.out()` becomes comments.
{
	const demo = join(ws, 'demo.strudel');
	const text = readFileSync(demo, 'utf8');
	const from = text.indexOf('await initHydra');
	const to = from < 0 ? -1 : text.indexOf('.out()', from);
	if (from >= 0 && to > from) {
		const end = to + '.out()'.length;
		const block = text.slice(from, end).split('\n').map((line) => `// ${line}`).join('\n');
		writeFileSync(demo, text.slice(0, from) + block + text.slice(end));
	}
}
// The acid techno example starts with its hats, bass and acid down, to be brought in live. In the walkthrough it is
// the bed of four scenes, so the copy starts with them up.
{
	const techno = join(ws, 'examples', '02-acid-techno.strudel');
	if (RECORDING === 'walkthrough' && existsSync(techno)) {
		let text = readFileSync(techno, 'utf8');
		for (const [name, value] of [['HATS', '.8'], ['ROLL', '.5'], ['BASS', '.8'], ['ACID', '.6']]) text = text.replace(`const ${name} = slider(0,`, `const ${name} = slider(${value},`);
		// With everything up it peaks at 3.5 of full scale (take of 2026-11-29), and the recorder writes 16-bit WAV,
		// which cuts everything above 1: the whole mix a quarter down.
		text = text.replace('all(x => x.djf(DJ))', 'all(x => x.djf(DJ).postgain(.25))');
		// The demo's tempo, so the crossfade between the two songs keeps the beat (the maintainer, 2026-11-29).
		text = text.replace('setcpm(132/4)', 'setcpm(133/4)');
		writeFileSync(techno, text);
	}
}

// A song of a recording's own (video/songs/), not one of the template.
if (existsSync(join(video, 'songs', song))) cpSync(join(video, 'songs', song), join(ws, song));

const exe = process.env.VSCODE_EXE ?? join(repo, '.vscode-test', readdirSync(join(repo, '.vscode-test')).find((d) => d.startsWith('vscode-win32')), 'Code.exe');
const profile = join(repo, 'tmp', 'video-profile');
// A port of its own, so the window is found and closed by it and never the maintainer's VS Code.
const PORT = 9347;
// Two runners on one port take each other's requests and both takes stand still.
if (await fetch(`http://127.0.0.1:${PORT}/json`).then(() => true, () => false)) {
	console.error(`[runner] a capture window already runs on port ${PORT}: end it first.`);
	process.exit(1);
}
const signals = join(assets, 'signals');
rmSync(signals, { recursive: true, force: true });
mkdirSync(signals, { recursive: true });
// A capture window that was ended by force can leave this cache broken, and then every view of the next one stays
// empty. VS Code makes it again.
rmSync(join(profile, 'user', 'Service Worker'), { recursive: true, force: true });
mkdirSync(join(profile, 'user', 'User'), { recursive: true });
writeFileSync(
	join(profile, 'user', 'User', 'settings.json'),
	JSON.stringify({
		'workbench.startupEditor': 'none',
		'workbench.secondarySideBar.defaultVisibility': 'hidden',
		'chat.commandCenter.enabled': false,
		'chat.disableAIFeatures': true,
		'git.openRepositoryInParentFolders': 'never',
		'git.enabled': false,
		'window.zoomLevel': LAYOUT?.zoomLevel ?? 0,
		'workbench.colorTheme': 'Default Dark Modern',
		'workbench.tips.enabled': false,
		'window.commandCenter': false,
		'editor.minimap.enabled': false,
		'workbench.editor.restoreViewState': false,
		'window.restoreWindows': 'none',
		'files.hotExit': 'off',
		'update.mode': 'none',
		'extensions.ignoreRecommendations': true,
		'telemetry.telemetryLevel': 'off',
		'strdltn.midi.debug': false,
		// Off by default: the scopes and piano rolls of the song were empty boxes in the take of 2026-12-05.
		'strdltn.visuals.inEditor': true,
		'strdltn.stage.showCode': true,
	}),
);
const env = Object.fromEntries(Object.entries(process.env).filter(([n]) => !/^(ELECTRON_|VSCODE_)/.test(n)));
Object.assign(env, {
	CAP_SIGNALS: signals,
	CAP_WS: ws,
	CAP_ONLY: only,
	CAP_RECORDING: RECORDING,
	CAP_SCENES: JSON.stringify(sceneSeconds),
	CAP_SONG_SECONDS: String(config.songSeconds),
	CAP_SONG: song,
	CAP_ONE_TAKE: ONE_TAKE ? '1' : '',
	CAP_SLOW_SHIM: SHIM,
	CAP_WORDS: existsSync(wordsFile) ? wordsFile : '',
});
const child = spawn(exe, [
	`--remote-debugging-port=${PORT}`, '--mute-audio',
	// A window behind others, or behind the lock screen, keeps painting.
	'--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
	`--extensionDevelopmentPath=${resolve(process.env.CAP_EXTENSION ?? repo)}`, `--extensionTestsPath=${join(video, 'scripts', 'driver.cjs')}`,
	`--user-data-dir=${join(profile, 'user')}`, `--extensions-dir=${join(profile, 'extensions')}`,
	'--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--disable-updates', ws,
], { env, stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;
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
		try { s.send(JSON.stringify({ id, method, params })); } catch { wait.delete(id); ok({ error: 'closed' }); }
		setTimeout(() => wait.has(id) && (wait.delete(id), ok({ error: 'timeout' })), 30000);
	});
	const ev = async (expression, userGesture = false) => {
		const r = await send('Runtime.evaluate', { expression, userGesture, awaitPromise: true, returnByValue: true });
		return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description;
	};
	return { send, ev, close: () => { try { s.close(); } catch {} } };
}

const workbench = async () => (await targets()).find((t) => t.type === 'page' && t.url.startsWith('vscode-file://'));
const webviews = async () => (await targets()).filter((t) => t.url.includes('vscode-webview') && t.webSocketDebuggerUrl);
const HOOK = `(() => { for (const w of [window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })]) if (w && w.__strdltnTest) return w.__strdltnTest; })()`;

// The workbench's DevTools session, kept open for the whole run: input, layout queries, tidying.
let wb;
let scene = null;
/** The one take (ONE_TAKE): its grab, and the pointer, the camera and the sound in seconds from its first frame. */
let track = null;
/** Why the take cannot go on (the window closed, the song's page stopped answering); the run ends with it. */
let broken = '';
child.on('exit', () => { broken ||= 'the VS Code window closed'; });
async function attach() {
	wb = await session((await workbench()).webSocketDebuggerUrl);
	if (LAYOUT) await wb.send('Emulation.setDeviceMetricsOverride', { width: LAYOUT.w, height: LAYOUT.h, deviceScaleFactor: 1, mobile: false });
}

/**
 * Each scene is the screen itself: ffmpeg's gdigrab records the window's client area at a steady 30 fps (x264
 * ultrafast, CRF 16) into captures/<scene>/take.mp4. The DevTools screencast before it sent a picture only on a
 * repaint, and froze for up to 400 ms under load (the showcase, 2026-11-29); its JPEGs were soft. The screen must be
 * unlocked and the window visible: it is put on top for the run.
 */
const FFMPEG = (() => {
	const base = join(video, 'node_modules', '.pnpm');
	const dir = readdirSync(base).find((d) => d.startsWith('@remotion+compositor-win32-x64'));
	return dir ? join(base, dir, 'node_modules', '@remotion', dir.replace('@remotion+', '').replace(/@.*$/, ''), 'ffmpeg.exe') : 'ffmpeg';
})();
let area = null;
async function grab(file) {
	if (picture === 'devtools') return repaints({ ffmpeg: FFMPEG, file, folder: join(repo, '.strdltn', 'tmp', 'pictures'), fps: FPS, url: (await workbench()).webSocketDebuggerUrl, ...(LAYOUT ? { w: LAYOUT.w, h: LAYOUT.h } : { w: area?.w ?? W, h: area?.h ?? H }) });
	const args = ['-hide_banner', '-y', '-f', 'gdigrab', '-framerate', String(FPS), '-draw_mouse', '0'];
	if (area) args.push('-offset_x', String(area.x), '-offset_y', String(area.y), '-video_size', `${area.w}x${area.h}`);
	args.push('-i', 'desktop', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', file);
	const ff = spawn(FFMPEG, args, { stdio: ['pipe', 'ignore', 'pipe'] });
	let text = '';
	const startedAt = await new Promise((resolve) => {
		ff.stderr.on('data', (chunk) => {
			text += chunk.toString();
			// gdigrab stamps its first frame with the wall clock: the time frame 0 of the scene shows.
			const m = /start: ([\d.]+)/.exec(text);
			if (m) resolve(Number(m[1]));
		});
		setTimeout(() => resolve(now()), 5000);
	});
	return {
		startedAt,
		stop: () =>
			new Promise((resolve) => {
				ff.on('exit', resolve);
				ff.stdin.write('q');
				setTimeout(() => (ff.kill(), resolve()), 20000);
			}),
	};
}

/** Whether the Windows session is locked: the screen grab then records black. */
function locked() {
	if (process.platform !== 'win32') return false;
	try {
		return execFileSync('powershell', ['-NoProfile', '-Command', '[bool](Get-Process -Name LogonUI -ErrorAction SilentlyContinue)'], { encoding: 'utf8' }).trim() === 'True';
	} catch {
		return false;
	}
}

const SLOW = Number(process.env.CAP_SLOW ?? 1);
let slow;
// The screen's own recorder keeps the wall clock.
const picture = SLOW > 1 ? 'devtools' : process.env.CAP_PICTURE ?? (locked() ? 'devtools' : 'screen');
console.log(`[picture] from ${picture === 'devtools' ? "the window's repaints" : 'the screen'}`);

const OVERLAY = `(() => { for (const d of [document, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument } catch { return null } })]) { const o = d && d.getElementById('unlock'); if (o && o.classList.contains('visible')) { o.click(); return 'clicked'; } } return 'none'; })()`;
const HIDE_WORKBENCH = `(() => { if (document.getElementById('capture-css')) return; const s = document.createElement('style'); s.id = 'capture-css'; s.textContent = '.monaco-scrollable-element > .scrollbar, .monaco-scrollable-element > .shadow { display: none !important; } .notifications-toasts { display: none !important; }'; document.head.appendChild(s); })()`;

/** Takes "[Extension Development Host]" out of the title bar, now and while the take runs (decision 11: no dev-host text in pictures). */
const UNTITLE = `(() => { const fix = () => { const w = document.createTreeWalker(document.querySelector('.part.titlebar') ?? document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes('[Extension Development Host]')) n.nodeValue = n.nodeValue.split('[Extension Development Host]').join('').replace(/^[\s-]+/, ''); }; fix(); if (!window.__untitle) window.__untitle = setInterval(fix, 500); })()`;
const HIDE_PAGE = `(() => { for (const d of [document, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentDocument } catch { return null } })]) { if (!d || !d.head || d.getElementById('capture-css')) continue; const s = d.createElement('style'); s.id = 'capture-css'; s.textContent = '::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; } * { scrollbar-width: none !important; }'; d.head.appendChild(s); } })()`;
/** Toasts are hidden, except in a scene that shows one (the recording's notification). */
let toasts = false;
let tidyingPages = false;
async function tidy() {
	await tidyWorkbench();
	// One round at a time: a page can take seconds to answer, and rounds on top of each other make it slower.
	if (tidyingPages) return;
	tidyingPages = true;
	await tidyPages();
	tidyingPages = false;
}

async function tidyWorkbench() {
	await wb?.ev(HIDE_WORKBENCH);
	await wb?.ev(UNTITLE);
	await wb?.ev(`(() => { const s = document.getElementById('capture-css'); if (s) s.disabled = false; const t = document.getElementById('capture-toasts'); const want = ${toasts}; if (want && !t) { const e = document.createElement('style'); e.id = 'capture-toasts'; e.textContent = '.notifications-toasts { display: flex !important; }'; document.head.appendChild(e); } if (!want && t) t.remove(); })()`);
}

async function tidyPages() {
	for (const t of await webviews()) {
		try {
			const s = await session(t.webSocketDebuggerUrl);
			await s.ev(HIDE_PAGE);
			await s.ev(OVERLAY, true);
			s.close();
		} catch {}
	}
}

// Where the take window goes: the top left corner of the second monitor when there is one, so the maintainer can
// work on the main monitor during a take (the runner's input goes through DevTools, not the real mouse). MONITOR=1
// keeps it on the main one.
const MONITOR = (() => {
	if (process.platform !== 'win32' || process.env.MONITOR === '1') return { x: 0, y: 0 };
	try {
		const script = [
			'Add-Type -AssemblyName System.Windows.Forms',
			`Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class D { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'`,
			'[D]::SetProcessDPIAware() | Out-Null',
			"$s = [System.Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1",
			"if ($s) { '{0} {1} {2} {3}' -f $s.Bounds.X, $s.Bounds.Y, $s.Bounds.Width, $s.Bounds.Height }",
		].join('; ');
		const out = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
		if (!out) return { x: 0, y: 0 };
		const [x, y, w, h] = out.split(/\s+/).map(Number);
		console.log(`[window] on the second monitor, ${w}x${h} at ${x},${y}`);
		// Windows 11 draws an invisible 8 px resize border left and right of the window: the client area then starts
		// at the monitor's left edge, and a 1920x1200 client area fills a 1920x1200 monitor.
		return { x: x - 8, y };
	} catch {
		return { x: 0, y: 0 };
	}
})();

// The real window at the size of the take (Browser.setWindowBounds does nothing in VS Code's Electron), on top of
// everything for the run, and where its client area is on the screen, for the grab.
function size() {
	if (process.platform !== 'win32') return;
	const script = [
		`Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct RECT { public int L, T, R, B; } public struct PT { public int X, Y; } public class W { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool EnableWindow(IntPtr h, bool on); [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref PT p); }'`,
		'[W]::SetProcessDPIAware() | Out-Null',
		// The Code.exe on our debugging port that owns a window: the process we started is only a launcher, and
		// VS Code may replace its first window with the workspace's (the run of 2026-11-29 found a window of 0x0).
		`$ids = (Get-CimInstance Win32_Process -Filter "Name='Code.exe'" | Where-Object { $_.CommandLine -match 'remote-debugging-port=${PORT}' }).ProcessId; $h = (Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle`,
		'[W]::ShowWindow($h, 9) | Out-Null',
		`[W]::SetWindowPos($h, [IntPtr](-1), ${MONITOR.x}, ${MONITOR.y}, ${W + 16}, ${H + 8}, 0x40) | Out-Null`,
		'[W]::SetForegroundWindow($h) | Out-Null',
		// The runner's hand works through DevTools: the real mouse over the window once opened a help box in a take.
		'[W]::EnableWindow($h, $false) | Out-Null',
		'Start-Sleep -Milliseconds 500',
		'$r = New-Object RECT; [W]::GetClientRect($h, [ref]$r) | Out-Null',
		'$p = New-Object PT; [W]::ClientToScreen($h, [ref]$p) | Out-Null',
		'"$($p.X) $($p.Y) $($r.R) $($r.B)"',
	].join('; ');
	try {
		const [x, y, w, h] = execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
		area = { x, y, w, h };
		console.log(`[window] client area ${w}x${h} at ${x},${y}`);
	} catch (error) {
		console.log(`[window] not resized: ${error.message}`);
	}
}

/**
 * Where something is in the window, as a box {x, y, w, h}. A target is
 *   { css, text?, has?, title?, nth?, in? }   an element: `text` the start of its text, `has` a part of it, `title`
 *                                            a regular expression on its title; `in: 'workbench'` for VS Code's own
 *   { code, at? }                            the place in the Strudel editor where `code` is written
 *   { x, y }                                 a point
 */
async function find(target) {
	if (!target) return null;
	if (target.x !== undefined && target.css === undefined) return { x: target.x, y: target.y, w: 0, h: 0 };
	return zoomed(await findZoomed(target));
}
async function findZoomed(target) {
	// `reveal`: scrolled into view first; a panel off the side of a row that scrolls is otherwise not there (SHRUB's
	// Devices panel in the FM-1 takes of 2026-11-29).
	const pick = `(doc, css, text, has, title, nth, reveal) => {
		const all = [...doc.querySelectorAll(css)].filter((e) => {
			const r = e.getBoundingClientRect();
			if (!r.width || !r.height) return false;
			const t = (e.textContent || '').trim();
			if (text !== null && !t.startsWith(text)) return false;
			if (has !== null && !t.includes(has)) return false;
			if (title !== null && !new RegExp(title, 'i').test(e.getAttribute('title') || e.getAttribute('aria-label') || '')) return false;
			return true;
		});
		const e = all[nth < 0 ? all.length + nth : nth];
		if (!e) return null;
		if (reveal) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		const r = e.getBoundingClientRect();
		return { x: r.left, y: r.top, w: r.width, h: r.height };
	}`;
	const args = [target.css, target.text ?? null, target.has ?? null, target.title ?? null, target.nth ?? 0, !!target.reveal].map((a) => JSON.stringify(a)).join(', ');
	if (target.in === 'workbench') return wb.ev(`(${pick})(document, ${args})`);
	const expression = target.code !== undefined
		? `(() => { const h = ${HOOK}; if (!h) return null; const text = h.text(); const at = text.indexOf(${JSON.stringify(target.code)}); if (at < 0) return null; const pos = at + (${JSON.stringify(target.at ?? 'start')} === 'end' ? ${JSON.stringify(target.code)}.length : 0); const c = h.coords(pos); if (!c) return null; const frame = document.querySelector('iframe'); const f = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 }; return { x: f.left + c.x - 1, y: f.top + c.y - 9, w: 2, h: 18 }; })()`
		: `(() => { const frame = document.querySelector('iframe'); const doc = frame ? frame.contentDocument : document; if (!doc) return null; const r = (${pick})(doc, ${args}); if (!r) return null; const f = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 }; return { x: f.left + r.x, y: f.top + r.y, w: r.w, h: r.h }; })()`;
	// The page that had this selector last time answers first; a busy page takes a second or more, and the scene waits.
	const pages = await visiblePages();
	const known = pages.find((p) => p.id === foundIn.get(target.css ?? 'code'));
	const answer = known && await findIn(known, expression, target.start);
	if (answer) return answer;
	const rest = pages.filter((p) => p !== known);
	const boxes = await Promise.all(rest.map((p) => findIn(p, expression, target.start)));
	const hit = boxes.findIndex(Boolean);
	if (hit < 0) return null;
	foundIn.set(target.css ?? 'code', rest[hit].id);
	return boxes[hit];
}

/** Which web page had a selector the last time, by the selector. */
const foundIn = new Map();

/** The web pages that are on screen, with the box of each. */
async function visiblePages() {
	const all = (await webviews()).map((t) => ({ url: t.webSocketDebuggerUrl, id: new URL(t.url).searchParams.get('id') }));
	const boxes = await wb.ev(`(() => { const frames = [...document.querySelectorAll('iframe')]; return ${JSON.stringify(all.map((p) => p.id))}.map((id) => { const f = frames.find((f) => f.src.includes(id)); if (!f || getComputedStyle(f).visibility === 'hidden') return null; const r = f.getBoundingClientRect(); return r.width && r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; }); })()`);
	return all.map((p, i) => ({ ...p, outer: Array.isArray(boxes) ? boxes[i] : null })).filter((p) => p.outer);
}

/**
 * The box `expression` answers in one page, on the window; null when it is not there or scrolled out of sight: its
 * middle, or with `start` its left end (a line of code can be wider than the window).
 */
async function findIn({ url, outer }, expression, start = false) {
	let s;
	try {
		s = await session(url);
		const inner = await s.ev(expression);
		if (!inner || typeof inner !== 'object') return null;
		const box = { x: outer.x + inner.x, y: outer.y + inner.y, w: inner.w, h: inner.h };
		const cy = box.y + box.h / 2;
		const cx = start ? box.x + 1 : box.x + box.w / 2;
		return cy < outer.y || cy > outer.y + outer.h || cx < outer.x || cx > outer.x + outer.w ? null : box;
	} catch {
		// A page that closed while it was asked: the target is not there.
		return null;
	} finally {
		s?.close();
	}
}

// The pointer: where it is, and every point it went through with its time, for the composition to draw.
const cursor = { x: W * 0.75, y: H * 0.3 };
let random = rng('start');
let pressed = false;
let ibeam = false;
const timeline = () => (ONE_TAKE ? track : scene);
const log = (kind, extra = {}) => timeline()?.cursor.push({ t: now() - timeline().start, x: Math.round(cursor.x * 10) / 10, y: Math.round(cursor.y * 10) / 10, kind, ...extra });
const MODIFIERS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const mods = (list = []) => list.reduce((n, m) => n | (MODIFIERS[m] ?? 0), 0);

async function moveTo(point, { width = 24, slow = 1, button = 'none', modifiers = 0, real = true } = {}) {
	const points = movePath(cursor, point, { width, random, slow });
	const start = now();
	for (const p of points) {
		const wait = start + p.t - now();
		if (wait > 0) await sleep(wait * 1000);
		cursor.x = p.x;
		cursor.y = p.y;
		// Not awaited but for the last point: a page that paints slowly answers each move late, and the hand would slow down with it.
		const sent = real ? wb.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button, buttons: button === 'left' ? 1 : 0, modifiers }) : undefined;
		log('move');
		if (p === points.at(-1)) await sent;
	}
}

async function press(type, button, clickCount, modifiers) {
	await wb.send('Input.dispatchMouseEvent', { type, x: cursor.x, y: cursor.y, button, buttons: type === 'mousePressed' && button === 'left' ? 1 : 0, clickCount, modifiers });
}

/** Points the pointer at a target: a move, then a rest on it. Returns the box, or null when it is not there. */
async function hover(target, { rest = true } = {}) {
	const box = await find(target);
	if (!box) return null;
	ibeam = target.code !== undefined || !!target.ibeam;
	await moveTo(aimAt(box, random), { width: box.w });
	log(ibeam ? 'ibeam' : 'arrow');
	if (rest) await sleep(timing.rest(random) * 1000);
	return box;
}

async function click(target, { double = false, right = false, modifiers = [] } = {}) {
	const box = await hover(target);
	if (!box) return null;
	const button = right ? 'right' : 'left';
	const m = mods(modifiers);
	await press('mousePressed', button, 1, m);
	log('down');
	const t = now();
	await sleep(timing.hold(random) * 1000);
	await press('mouseReleased', button, 1, m);
	log('up');
	if (double) {
		await sleep(random.between(0.08, 0.13) * 1000);
		await press('mousePressed', button, 2, m);
		log('down');
		await sleep(timing.hold(random) * 1000);
		await press('mouseReleased', button, 2, m);
		log('up');
	}
	await sleep(120);
	return { ...box, t };
}

/**
 * A drag from a target to another target or by an offset. `real: false` is for a drag the page cannot get from
 * DevTools (an HTML drag and drop between views, see "Drop relay" in doc/ARCHITECTURE.md): the pointer moves with no
 * button held and the composition draws it pressed; the driver makes the drop through the extension's API.
 */
async function drag(from, to, { real = true, by, modifiers = [], steps } = {}) {
	const box = await hover(from);
	if (!box) return null;
	const m = mods(modifiers);
	if (real) await press('mousePressed', 'left', 1, m);
	pressed = true;
	log('down');
	const t = now();
	await sleep(timing.dragWait * 1000);
	let end;
	if (by) end = { x: cursor.x + by.x, y: cursor.y + by.y };
	else {
		const b = await find(to);
		if (!b) end = { ...cursor };
		else end = aimAt(b, random);
	}
	if (steps) {
		// A hand that goes back and forth on a fader: through each point in turn.
		for (const p of steps) await moveTo({ x: cursor.x + p.x, y: cursor.y + p.y }, { slow: timing.dragSlow, button: real ? 'left' : 'none', modifiers: m });
	} else await moveTo(end, { slow: timing.dragSlow, button: real ? 'left' : 'none', modifiers: m, width: 40 });
	await sleep(timing.dragSettle * 1000);
	if (real) await press('mouseReleased', 'left', 1, m);
	pressed = false;
	log('up');
	return { from: box, to: { ...cursor }, t };
}

async function key(k, modifiers = []) {
	const codes = { End: 35, Home: 36, Enter: 13, Backspace: 8, Escape: 27, Delete: 46, Tab: 9, ArrowDown: 40, ArrowUp: 38 };
	const vk = codes[k] ?? k.toUpperCase().charCodeAt(0);
	const code = codes[k] ? k : `Key${k.toUpperCase()}`;
	const params = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: mods(modifiers) };
	await wb.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...params });
	await wb.send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}

async function type(text) {
	for (const ch of text) {
		if (ch === '\n') await key('Enter');
		else await wb.send('Input.insertText', { text: ch });
		await sleep(timing.key(random) * 1000);
	}
}

/** The camera's wishes, for the composition: from now, frame this box (null: the whole window). */
async function zoom(target, pad = 40) {
	let rect = null;
	if (target && target.region) {
		const selector = { editor: '.part.editor', panel: '.part.panel', sidebar: '.part.sidebar' }[target.region];
		rect = selector ? await wb.ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`) : null;
	} else if (target && target.box) rect = target.box;
	else if (target) rect = await find(target);
	if (rect && pad) rect = { x: rect.x - pad, y: rect.y - pad, w: rect.w + 2 * pad, h: rect.h + 2 * pad };
	timeline()?.zoom.push({ t: now() - timeline().start, rect });
	return rect;
}

/** What a step of a tutorial speaks of: its line of code and its devices, as boxes for the composition. */
async function mark({ step, line, cards, again, swap, code, on }) {
	// The last one first, so a row that scrolls ends with the first in sight.
	for (const css of [...cards].reverse()) await find({ css, reveal: true });
	await sleep(120);
	const boxes = [];
	for (const css of cards) boxes.push(await find({ css }));
	const seen = boxes.filter(Boolean);
	if (seen.length < cards.length) console.log(`[mark] ${step}: ${seen.length} of ${cards.length} devices in sight`);
	timeline()?.marks?.push({ t: now() - timeline().start, step, line: line ? await find(line) : null, cards: seen, ...(again ? { again } : {}), ...(swap ? { swap } : {}), ...(code ? { code } : {}), ...(on?.length ? { on } : {}) });
	return seen.length;
}

/** The engine that plays the song: the webview whose hook's text starts as the song does. */
async function engine() {
	const head = readFileSync(join(ws, song), 'utf8').split('\n')[0];
	// The page in the Strudel editor first: after a trip to the native editor, the stage page of strdltn::Visuals still
	// holds the same song, and the sound of scene 10 was once recorded from it, nearly silent (2026-11-29).
	let other = null;
	for (const t of await webviews()) {
		try {
			const s = await session(t.webSocketDebuggerUrl);
			const found = await s.ev(`(() => { const h = ${HOOK}; return h ? { head: h.text().split('\\n')[0], mode: h.mode ? h.mode() : null } : null })()`);
			if (found?.head === head && found.mode === 'editor') {
				other?.close();
				return s;
			}
			if (found?.head === head && !other) other = s;
			else s.close();
		} catch {}
	}
	if (other) return other;
	return null;
}

/** Pulls the WAV the hook's recorder built, in 1 MB base64 chunks. */
async function download(e, chunks) {
	const parts = [];
	for (let i = 0; i < chunks; i++) {
		const part = await e.ev(`${HOOK}.record.chunk(${i})`);
		if (typeof part !== 'string') throw new Error(`chunk ${i} of ${chunks} did not come: ${part}`);
		parts.push(Buffer.from(part, 'base64'));
	}
	return Buffer.concat(parts);
}

// The walkthrough's sound: what the engine played during the scene, from the moment the scene started. A scene that
// presses Record, or swaps the engine (Ctrl+Alt+M), cuts it into parts (audioCut, audioResume).
async function audioStart() {
	const e = await engine();
	if (!e) return 'no engine';
	for (let i = 0; i < 40; i++) {
		const said = await e.ev(`${HOOK}.record.start()`);
		if (String(said).startsWith('recording')) {
			timeline().audio.push({ engine: e, offset: now() - timeline().start });
			return said;
		}
		await sleep(100);
	}
	e.close();
	return 'not recording';
}
/**
 * Ends the oldest part that records. `stopSong`: its song stops too, inside its own page, once its sound is in: a
 * crossfade lets the old song play on under the new one, and only the song in front can be stopped by command.
 */
async function audioCut({ stopSong = false } = {}) {
	const part = timeline()?.audio.find((a) => a.engine);
	if (!part) return 'nothing recording';
	const { engine: e } = part;
	delete part.engine;
	const { chunks, peak, seconds } = (await e.ev(`${HOOK}.record.stop(false)`)) ?? {};
	if (!chunks) return 'no take';
	const file = `${ONE_TAKE ? 'take' : scene.id}-${timeline().audio.indexOf(part)}.wav`;
	mkdirSync(join(assets, 'audio'), { recursive: true });
	writeFileSync(join(assets, 'audio', file), await download(e, chunks));
	if (stopSong) await e.ev(`(() => { for (const w of [window, ...[...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow } catch { return null } })]) if (w && w.__strdltnTest) { w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'stop' } })); return true; } return false; })()`);
	e.close();
	Object.assign(part, { file, peak, seconds });
	return `${file}: ${seconds?.toFixed(1)} s, peak ${peak?.toFixed(2)}`;
}

async function recordSong(seconds) {
	const e = await engine();
	if (!e) throw new Error('no engine plays the song');
	console.log('[song]', await e.ev(`${HOOK}.record.start()`));
	await sleep(seconds * 1000);
	const { chunks, peak } = await e.ev(`${HOOK}.record.stop()`);
	console.log(`[song] peak ${peak.toFixed(3)} of full scale (${(20 * Math.log10(peak)).toFixed(1)} dB), scaled to 0.95`);
	const wav = await download(e, chunks);
	e.close();
	mkdirSync(join(assets, 'song'), { recursive: true });
	writeFileSync(join(assets, 'song', config.song.replace(/\.strudel$/, '.wav')), wav);
	console.log('[song]', Math.round(wav.length / 1e6), 'MB');
}

const manifestFile = join(assets, 'captures', 'manifest.json');
mkdirSync(join(assets, 'captures'), { recursive: true });
// A one take holds the scenes of this run and no other: the marks of an older take are of another grab.
const manifest = !ONE_TAKE && existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};

async function sceneStart({ id }) {
	if (ONE_TAKE) return oneTakeStart(id);
	const dir = join(assets, 'captures', id);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	random = rng(id);
	if (picture === 'screen' && locked()) console.log(`[${id}] WARNING: the screen is locked, this scene records black`);
	scene = { id, dir, start: now(), cursor: [], zoom: [], audio: [] };
	scene.grab = await grab(join(dir, 'take.mp4'));
	scene.start = scene.grab.startedAt;
	log(ibeam ? 'ibeam' : 'arrow');
	return { t0: scene.start };
}

async function sceneEnd() {
	if (ONE_TAKE) return oneTakeEnd();
	const end = now();
	await scene.grab.stop();
	const seconds = end - scene.start;
	const count = Math.round(seconds * FPS);
	manifest[scene.id] = {
		...manifest[scene.id],
		seconds: Math.round(seconds * 100) / 100,
		window: { w: area?.w ?? W, h: area?.h ?? H },
		video: 'take.mp4',
		// One entry per frame of the scene, so the compositions count them as before; the pictures are in take.mp4.
		frames: new Array(count).fill(''),
		cursor: scene.cursor,
		zoom: scene.zoom,
		audio: scene.audio.filter((a) => a.file).map(({ file, offset, peak }) => ({ file, offset: Math.round(offset * 1000) / 1000, peak })),
	};
	writeFileSync(manifestFile, JSON.stringify(manifest));
	console.log(`[${scene.id}] ${count} frames grabbed, ${seconds.toFixed(1)} s (voice ${durations[scene.id]} s)`);
	scene = null;
	return { seconds };
}

/** A scene of the one take: a mark in it. The first one starts the grab and the sound. */
async function oneTakeStart(id) {
	if (!track) {
		const dir = join(assets, 'captures', 'take');
		rmSync(dir, { recursive: true, force: true });
		mkdirSync(dir, { recursive: true });
		if (picture === 'screen' && locked()) console.log('[take] WARNING: the screen is locked, the take records black');
		track = { start: now(), cursor: [], zoom: [], audio: [], marks: [] };
		track.grab = await grab(join(dir, 'take.mp4'));
		track.start = track.grab.startedAt;
		log(ibeam ? 'ibeam' : 'arrow');
		console.log('[take] sound:', await audioStart());
		// The page that records can go away under the take (the FM-1 take of 2026-11-29 ended with no sound): every
		// 2 s, how much it holds, and the moment it stops answering.
		let lastFrames = -1;
		let unanswered = 0;
		track.watch = setInterval(async () => {
			const part = track?.audio.find((a) => a.engine);
			if (!part) return;
			let frames;
			try {
				frames = await part.engine.ev(`(() => { const h = ${HOOK}; return h ? h.record.frames() : 'no hook' })()`);
			} catch (error) {
				frames = `error ${error?.message ?? error}`;
			}
			unanswered = typeof frames === 'number' ? 0 : unanswered + 1;
			if (unanswered > 2) broken ||= `the song's page stopped answering ${(now() - track.start).toFixed(0)} s into the take`;
			if (typeof frames !== 'number' || frames < lastFrames) console.log(`[take] ${(now() - track.start).toFixed(1)} s: recorder ${frames} (was ${lastFrames})`);
			lastFrames = typeof frames === 'number' ? frames : lastFrames;
		}, 2000);
	}
	random = rng(id);
	scene = { id, start: now() };
	manifest[id] = { start: Math.round((scene.start - track.start) * 1000) / 1000 };
	return { t0: scene.start };
}
async function oneTakeEnd() {
	const end = now();
	manifest[scene.id].end = Math.round((end - track.start) * 1000) / 1000;
	console.log(`[${scene.id}] ${manifest[scene.id].start.toFixed(1)} s to ${manifest[scene.id].end.toFixed(1)} s of the take (voice ${durations[scene.id]} s)`);
	writeFileSync(manifestFile, JSON.stringify(manifest));
	scene = null;
	return { seconds: end - track.start };
}
/** The end of the one take: the sound and the grab stop, and the take goes in the manifest as `take`. */
async function takeEnd() {
	if (!track) return null;
	clearInterval(track.watch);
	console.log('[take] sound:', await audioCut());
	await slow?.report();
	const end = now();
	await track.grab.stop();
	const seconds = end - track.start;
	manifest.take = {
		seconds: Math.round(seconds * 100) / 100,
		window: LAYOUT ? { w: LAYOUT.w, h: LAYOUT.h } : { w: area?.w ?? W, h: area?.h ?? H },
		video: 'take.mp4',
		frames: new Array(Math.round(seconds * FPS)).fill(''),
		cursor: track.cursor,
		zoom: track.zoom,
		marks: track.marks,
		audio: track.audio.filter((a) => a.file).map(({ file, offset, peak, seconds }) => ({ file, offset: Math.round(offset * 1000) / 1000, peak, seconds })),
	};
	writeFileSync(manifestFile, JSON.stringify(manifest));
	console.log(`[take] ${seconds.toFixed(1)} s, ${manifest.take.audio.length} sound parts`);
	track = null;
	return { seconds };
}

const OPS = {
	/** Slows every clock from here on; the driver slows its own by the answer. */
	slow: () => slow?.start(SLOW).catch((error) => { broken = error.message; throw error; }) ?? null,
	sceneStart,
	sceneEnd,
	takeEnd,
	speech: ({ id, stretches, cues }) => { Object.assign((manifest[id] ??= {}), { speech: stretches, cues }); return true; },
	/** The engine to record from and scroll in is the one that plays this song now. */
	useSong: ({ file }) => {
		song = file;
		return song;
	},
	song: ({ seconds }) => recordSong(seconds),
	find: ({ target }) => find(target),
	hover: ({ target, rest }) => hover(target, { rest }),
	click: ({ target, ...o }) => click(target, o),
	drag: ({ from, to, ...o }) => drag(from, to, o),
	move: async ({ x, y }) => { await moveTo({ x, y }); log(ibeam ? 'ibeam' : 'arrow'); return true; },
	type: ({ text }) => type(text),
	key: ({ key: k, modifiers }) => key(k, modifiers),
	zoom: ({ target, pad }) => zoom(target, pad),
	mark,
	toasts: ({ on }) => { toasts = !!on; return tidyWorkbench(); },
	scroll: async ({ text, ms }) => { const e = await engine(); const r = await e?.ev(`${HOOK}.scrollTo(${JSON.stringify(text)}, ${ms ?? 1500})`); e?.close(); return r; },
	audioCut: ({ stopSong } = {}) => audioCut({ stopSong }),
	audioResume: () => audioStart(),
	// A take made by the song's own Record button, laid in the scene's sound where it started (`mark`).
	audioMark: () => ({ t: now() - (timeline()?.start ?? now()) }),
	audioAdd: ({ path, offset }) => {
		const file = `${ONE_TAKE ? 'take' : scene.id}-${timeline().audio.length}.wav`;
		mkdirSync(join(assets, 'audio'), { recursive: true });
		cpSync(path, join(assets, 'audio', file));
		// Its length, from the WAV header, for the crossfades of the composition: a part without one runs to the end.
		const wav = readFileSync(path);
		const bytesPerSecond = wav.readUInt32LE(28);
		const data = wav.indexOf('data', 12);
		const seconds = data > 0 && bytesPerSecond ? wav.readUInt32LE(data + 4) / bytesPerSecond : undefined;
		timeline().audio.push({ file, offset, seconds });
		return file;
	},
	/** The wheel over a target, `dy` pixels in `steps` notches, as a hand scrolls a list. */
	wheel: async ({ target, dy, steps = 6 }) => {
		const box = await hover(target);
		if (!box) return null;
		for (let i = 0; i < steps; i++) {
			await wb.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cursor.x, y: cursor.y, deltaX: 0, deltaY: dy / steps });
			await sleep(random.between(90, 160));
		}
		return box;
	},
	resize: () => size(),
};

process.on('unhandledRejection', (e) => console.log('[runner] error:', e?.stack ?? e));
let tidying;
try {
	// The workbench, there for 3 s in a row: VS Code may close its first window and open the workspace in another.
	for (let steady = 0, waited = 0; steady < 6; waited++) {
		steady = (await workbench()) ? steady + 1 : 0;
		if (waited > 240) throw new Error('no steady VS Code window after 2 minutes');
		await sleep(500);
	}
	if (picture === 'screen' && locked()) throw new Error('the screen is locked: the screen grab would record black. Unlock it, or record with CAP_PICTURE=devtools.');
	size();
	if (SLOW > 1) slow = await slowMotion(PORT);
	// The driver opens the song after this: its page has to be born with the slowed clocks.
	writeFileSync(join(signals, 'attached'), '');
	await attach();
	tidying = setInterval(() => void tidy(), 1500);
	while (!existsSync(join(signals, 'finished'))) {
		if (broken) throw new Error(broken);
		for (const want of readdirSync(signals).filter((f) => f.endsWith('.req')).sort()) {
			const body = JSON.parse(readFileSync(join(signals, want), 'utf8'));
			rmSync(join(signals, want));
			let result;
			const asked = now();
			try {
				result = await OPS[body.op](body);
			} catch (error) {
				console.log(`[${body.op}] failed:`, error?.message ?? error);
				result = { error: String(error?.message ?? error) };
			}
			// A request that takes long makes the scene late.
			if (body.op !== 'drag' && now() - asked > 1) console.log(`[${body.op}] ${(now() - asked).toFixed(1)} s: ${JSON.stringify(body.target ?? null)}`);
			// Written whole, then renamed: the driver reads a .res as soon as it exists, and once read half of one
			// ("Unexpected end of JSON input", take of 2026-11-29).
			const res = join(signals, want.replace(/\.req$/, '.res'));
			writeFileSync(`${res}.tmp`, JSON.stringify(result ?? null));
			renameSync(`${res}.tmp`, res);
		}
		await sleep(30);
	}
	if (existsSync(join(signals, 'error.txt'))) console.log('[driver]', readFileSync(join(signals, 'error.txt'), 'utf8'));
	if (existsSync(join(signals, 'driver.log'))) console.log(readFileSync(join(signals, 'driver.log'), 'utf8'));
} catch (error) {
	console.log('[runner] error:', error?.stack ?? error);
	// A failed capture must not go on to the render of whatever an older capture left (`pnpm promo` runs both).
	process.exitCode = 1;
} finally {
	clearInterval(tidying);
	clearInterval(track?.watch);
	await (track ?? scene)?.grab?.stop().catch(() => undefined);
	wb?.close();
	slow?.close();
	await sleep(2000);
	// Only this window: the process we started, and whatever still listens on our own debugging port.
	try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
	console.log('exit');
}
