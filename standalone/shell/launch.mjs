// Starts the strdltn shell: the VSCodium web server (reh-web) with the extension of this
// repo, behind a small proxy on http://localhost:8800, and the installed Chrome (or Edge)
// as an app window on it. Closing the window stops the server.
//
//   node standalone/shell/launch.mjs [folder] [--debug] [--engine] [--no-window]
//
// folder       the music folder to open (default: strdltn-template/ of this repo)
// --debug      the browser listens for the DevTools protocol on port 9340
// --engine     also opens the audio engine page http://127.0.0.1:8801/ (started elsewhere)
// --no-window  starts only the server and the proxy
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ensureServer, root, work } from './fetch.mjs';
import { startProxy } from './proxy.mjs';
import { configurationDefaults, productConfiguration, windowIndicator } from './settings.mjs';

const PUBLIC_PORT = 8800;
const SERVER_PORT = 8799;
const DEBUG_PORT = 9340;
const ENGINE_URL = 'http://127.0.0.1:8801/';

const flags = new Set(process.argv.slice(2).filter((arg) => arg.startsWith('--')));
const folder = resolve(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? join(root, 'strdltn-template'));
const dirs = {
	user: join(work, 'user-data'),
	server: join(work, 'server-data'),
	extensions: join(work, 'extensions'),
	browser: join(work, 'browser-profile'),
};

// The extensions dir holds one junction to this repo, so a `pnpm build` is picked up on
// the next window reload without packaging a .vsix.
function linkExtension() {
	mkdirSync(dirs.extensions, { recursive: true });
	const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
	const link = join(dirs.extensions, `${manifest.publisher}.${manifest.name}-${manifest.version}`);
	if (!existsSync(link)) execFileSync('cmd.exe', ['/d', '/c', 'mklink', '/J', link, root], { stdio: 'ignore' });
	if (!existsSync(join(root, 'dist', 'extension.cjs'))) console.warn('dist/extension.cjs is missing: run pnpm build first');
}

// Machine settings reach the extension host too; the workbench gets the same values as
// configurationDefaults through the proxy, which also covers the application-scoped ones.
function writeMachineSettings() {
	const machine = join(dirs.server, 'data', 'Machine');
	mkdirSync(machine, { recursive: true });
	writeFileSync(join(machine, 'settings.json'), JSON.stringify(configurationDefaults, null, '\t'));
}

function startServer(serverDir) {
	const args = [
		join(serverDir, 'out', 'server-main.js'),
		'--host', '127.0.0.1',
		'--port', String(SERVER_PORT),
		'--without-connection-token',
		'--accept-server-license-terms',
		'--telemetry-level', 'off',
		'--disable-workspace-trust',
		'--user-data-dir', dirs.user,
		'--server-data-dir', dirs.server,
		'--extensions-dir', dirs.extensions,
		'--default-folder', folder,
	];
	const server = spawn(join(serverDir, 'node.exe'), args, { stdio: ['ignore', 'inherit', 'inherit'] });
	server.on('exit', (code) => console.log(`server exited (${code})`));
	return server;
}

async function waitUntilAnswers(url, seconds = 30) {
	for (let i = 0; i < seconds * 4; i++) {
		try {
			if ((await fetch(url)).ok) return;
		} catch {
			// Not listening yet: try again.
		}
		await new Promise((done) => setTimeout(done, 250));
	}
	throw new Error(`${url} did not answer in ${seconds} s`);
}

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
		`--user-data-dir=${dirs.browser}`,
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

// taskkill /T: the server forks the extension host and file watchers, which outlive a plain kill.
function stopTree(child) {
	if (child.exitCode !== null || child.pid === undefined) return;
	try {
		execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
	} catch (error) {
		console.warn(`taskkill ${child.pid}: ${error.message}`);
	}
}

const serverDir = await ensureServer();
linkExtension();
writeMachineSettings();
const server = startServer(serverDir);
const proxy = await startProxy({ publicPort: PUBLIC_PORT, upstreamPort: SERVER_PORT, options: { productConfiguration, configurationDefaults, windowIndicator } });
const stop = () => {
	stopTree(server);
	proxy.close();
	process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
await waitUntilAnswers(`http://127.0.0.1:${PUBLIC_PORT}/version`);
// The workbench reads a ?folder= value that starts with "/" as a path on the server.
const url = `http://localhost:${PUBLIC_PORT}/?folder=${encodeURIComponent('/' + folder.replaceAll('\\', '/'))}`;
console.log(`strdltn shell on ${url}`);
if (!flags.has('--no-window')) {
	const browser = findBrowser();
	const window = openWindow(browser, url);
	if (flags.has('--engine')) setTimeout(() => openWindow(browser, ENGINE_URL), 1500);
	window.on('exit', stop);
}
