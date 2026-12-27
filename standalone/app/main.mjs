// The Electron main process of the standalone app. In the dev setup launch.mjs starts the servers and gives the
// addresses on the command line; the packaged app (no --strdltn-engine) starts them itself (packaged.mjs). The engine
// page is served by the extension once it activates, so its window tries the address again until it loads.
//
//   electron.exe standalone/app --strdltn-engine=<url> [--strdltn-workbench=<url>] [--strdltn-user-data=<dir>]
//   strdltn.exe [folder]
//
// The engine page gets a top-level window of its own. Chromium gives the AudioWorklet thread of a page real-time
// priority only when the page is the outermost frame; inside a webview, an iframe or a BrowserView it would not be.
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';
import { startPackaged } from './packaged.mjs';

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const given = { engine: arg('strdltn-engine'), workbench: arg('strdltn-workbench') };
const packaged = !given.engine;
const userData = arg('strdltn-user-data');

// Before ready: the switch is read when the first renderer starts. It also lets the workbench's webviews resume their
// AudioContext without a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (userData) app.setPath('userData', userData);

// The packaged app runs once: a second start would find the servers' ports taken.
if (packaged && !app.requestSingleInstanceLock()) app.quit();

const MIDI = new Set(['midi', 'midiSysex']);

/** WebMIDI (with SysEx, which WebMidi.js asks for) for the engine page only. Every other permission as Electron's default. */
function allowMidiForEngine(engineOrigin) {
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

/** The servers of the packaged app, stopped when the app quits. A failure is shown, since there is no terminal. */
async function startServers() {
	try {
		const started = await startPackaged(process.argv, { resources: process.resourcesPath, userData: app.getPath('userData'), documents: app.getPath('documents') });
		app.on('will-quit', started.stop);
		return started;
	} catch (error) {
		dialog.showErrorBox('strdltn could not start', String(error?.stack ?? error));
		app.quit();
		return undefined;
	}
}

app.whenReady().then(async () => {
	Menu.setApplicationMenu(null);
	const addresses = packaged ? await startServers() : given;
	if (!addresses) return;
	const { engine, workbench } = addresses;
	allowMidiForEngine(new URL(engine).origin);
	// No background throttling: a stage behind another window must not slow the scheduler's timer.
	retryUntilServed(openWindow('engine', engine, { title: 'strdltn stage', webPreferences: { backgroundThrottling: false } }), engine);
	// The workbench is the app: closing it ends the stage too.
	if (workbench) openWindow('workbench', workbench, { title: 'strdltn', width: 1400, height: 900, webPreferences: { backgroundThrottling: false } }).on('closed', () => app.quit());
});

app.on('window-all-closed', () => app.quit());
