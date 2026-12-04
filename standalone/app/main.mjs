// The Electron main process of the standalone app. It only opens windows: launch.mjs starts the servers and gives the
// addresses on the command line. The engine page is served by the extension once it activates, so its window tries
// the address again until it loads.
//
//   electron.exe standalone/app --strdltn-engine=<url> [--strdltn-workbench=<url>] [--strdltn-user-data=<dir>]
//
// The engine page gets a top-level window of its own. Chromium gives the AudioWorklet thread of a page real-time
// priority only when the page is the outermost frame; inside a webview, an iframe or a BrowserView it would not be.
import { app, BrowserWindow, Menu, session, shell } from 'electron';

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const engineUrl = arg('strdltn-engine');
const workbenchUrl = arg('strdltn-workbench');
const userData = arg('strdltn-user-data');

// Before ready: the switch is read when the first renderer starts. It also lets the workbench's webviews resume their
// AudioContext without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (userData) app.setPath('userData', userData);

const MIDI = new Set(['midi', 'midiSysex']);
const engineOrigin = engineUrl ? new URL(engineUrl).origin : undefined;

/** WebMIDI (with SysEx, which WebMidi.js asks for) for the engine page only. Every other permission as Electron's default. */
function allowMidiForEngine() {
	const allowed = (permission, origin) => !MIDI.has(permission) || origin === engineOrigin;
	session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
		callback(allowed(permission, new URL(details.requestingUrl ?? contents.getURL()).origin));
	});
	session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) => allowed(permission, new URL(requestingOrigin).origin));
}

/** Links that would open a new window go to the default browser. */
function openLinksOutside(window) {
	window.webContents.setWindowOpenHandler(({ url }) => {
		if (/^https?:/.test(url)) void shell.openExternal(url);
		return { action: 'deny' };
	});
}

/** `role` names the window in the line that gives its renderer's process id, which the measurements read. */
function openWindow(role, url, options) {
	const window = new BrowserWindow({ width: 1280, height: 800, show: true, autoHideMenuBar: true, ...options });
	openLinksOutside(window);
	window.webContents.on('did-finish-load', () => console.log(`strdltn: ${role} renderer pid ${window.webContents.getOSProcessId()}`));
	void window.loadURL(url);
	return window;
}

/** A page that is not served yet (connection refused) is loaded again a second later. */
function retryUntilServed(window, url) {
	window.webContents.on('did-fail-load', (_event, code, _description, failedUrl, mainFrame) => {
		if (mainFrame && failedUrl.startsWith(url.split('?')[0]) && !window.isDestroyed()) setTimeout(() => void window.loadURL(url), 1000);
	});
}

app.whenReady().then(() => {
	Menu.setApplicationMenu(null);
	allowMidiForEngine();
	// No background throttling: a stage behind another window must not slow the scheduler's timer.
	if (engineUrl) retryUntilServed(openWindow('engine', engineUrl, { title: 'strdltn stage', webPreferences: { backgroundThrottling: false } }), engineUrl);
	// The workbench is the app: closing it ends the stage too.
	if (workbenchUrl) openWindow('workbench', workbenchUrl, { title: 'strdltn', width: 1400, height: 900, webPreferences: { backgroundThrottling: false } }).on('closed', () => app.quit());
});

app.on('window-all-closed', () => app.quit());
