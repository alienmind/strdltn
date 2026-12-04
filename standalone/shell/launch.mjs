// Starts the strdltn shell in the installed Chrome (or Edge): the VSCodium web server (reh-web) with the extension of
// this repo, behind a small proxy on http://localhost:8800, and an app window on it. Closing the window stops the
// server. The standalone app (standalone/app/) does the same in Electron, with the engine page; this is the fallback.
//
//   node standalone/shell/launch.mjs [folder] [--debug] [--engine] [--no-window]
//
// folder       the music folder to open (default: strdltn-template/ of this repo)
// --debug      the browser listens for the DevTools protocol on port 9340
// --engine     also opens the engine page at STRDLTN_ENGINE_URL (served by the extension when that variable is set)
// --no-window  starts only the server and the proxy
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startCodeServer } from './codeServer.mjs';
import { root, work } from './fetch.mjs';

const DEBUG_PORT = 9340;
const ENGINE_URL = process.env.STRDLTN_ENGINE_URL;

const flags = new Set(process.argv.slice(2).filter((arg) => arg.startsWith('--')));
const folder = resolve(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? join(root, 'strdltn-template'));
const browserProfile = join(work, 'browser-profile');

function findBrowser() {
	const candidates = [
		join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
		join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
		join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
		join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
		join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
	];
	const found = candidates.find((path) => existsSync(path));
	if (!found) throw new Error('neither Chrome nor Edge found');
	return found;
}

// The first launch on a profile is the browser process and lives as long as its windows.
// A second launch on the same profile only hands its --app URL over and exits.
function openWindow(browser, url) {
	const args = [
		`--user-data-dir=${browserProfile}`,
		`--app=${url}`,
		'--no-first-run',
		'--no-default-browser-check',
		'--autoplay-policy=no-user-gesture-required',
		'--disable-background-timer-throttling',
		'--disable-renderer-backgrounding',
		'--disable-backgrounding-occluded-windows',
	];
	if (flags.has('--debug')) args.push(`--remote-debugging-port=${DEBUG_PORT}`);
	return spawn(browser, args, { stdio: 'ignore' });
}

const shell = await startCodeServer(folder);
const stop = () => {
	shell.stop();
	process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
console.log(`strdltn shell on ${shell.url}`);
if (!flags.has('--no-window')) {
	const browser = findBrowser();
	const window = openWindow(browser, shell.url);
	if (flags.has('--engine') && ENGINE_URL) setTimeout(() => openWindow(browser, ENGINE_URL), 1500);
	window.on('exit', stop);
}
