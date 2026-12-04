// The standalone app: the Code-OSS server with the extension and its proxy (standalone/shell/), and Electron with two
// windows on them. The extension host gets STRDLTN_ENGINE_URL, the address with a fresh token where the extension's own
// engine server (src/extension/engineServer.ts) serves the engine page; Play in the editor then plays there and the
// webviews stay silent. The engine window loads that address and tries again until the extension serves it. Closing
// the workbench window stops everything.
//
//   pnpm standalone [folder] [--build] [--debug] [--query=visuals=0,fps=60] [--user-data=<dir>]
//
// folder    the music folder to open (default: strdltn-template/ of this repo)
// --build   builds the extension and the engine page even when a build is there
// --debug   Electron listens for the DevTools protocol on port 9340
// --query   parameters of the engine page's address, commas for `&`
// --user-data  Electron's profile (the workbench's open editors and settings live there); default
//           .strdltn/tmp/standalone/electron-profile
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startCodeServer, stopTree } from '../shell/codeServer.mjs';
import { root, work } from '../shell/fetch.mjs';
import { ensureElectron } from './fetch.mjs';

export const DEBUG_PORT = 9340;
const ENGINE_PORT = 8801;
const APP_DIR = import.meta.dirname;

function parseArgs(argv) {
	const options = { folder: join(root, 'strdltn-template'), build: false, debug: false, query: '', userData: join(work, 'electron-profile') };
	for (const arg of argv) {
		if (arg === '--build') options.build = true;
		else if (arg === '--debug') options.debug = true;
		else if (arg.startsWith('--user-data=')) options.userData = resolve(arg.slice('--user-data='.length));
		else if (arg.startsWith('--query=')) options.query = arg.slice('--query='.length).replaceAll(',', '&');
		else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
		else options.folder = resolve(arg);
	}
	return options;
}

/** The extension and its engine page (dist/), when missing or asked for. */
function build(force) {
	if (force || !existsSync(join(root, 'dist', 'engine.js'))) execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { cwd: root, stdio: 'inherit' });
}

/** Electron with the engine window, and the workbench window when given. It inherits this process's affinity. */
export function startElectron(electron, { engine, workbench, userData, debug }) {
	const args = [APP_DIR, `--strdltn-engine=${engine}`, ...(workbench ? [`--strdltn-workbench=${workbench}`] : []), `--strdltn-user-data=${userData}`];
	if (debug) args.push(`--remote-debugging-port=${typeof debug === 'number' ? debug : DEBUG_PORT}`);
	return spawn(electron, args, { stdio: ['ignore', 'inherit', 'inherit'] });
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	build(options.build);
	const electron = await ensureElectron();
	// measure.mjs gives its own address, to drive the page too.
	const engineUrl = process.env.STRDLTN_ENGINE_URL ?? `http://127.0.0.1:${ENGINE_PORT}/${randomBytes(24).toString('base64url')}/`;
	const shell = await startCodeServer(options.folder, { STRDLTN_ENGINE_URL: engineUrl });
	let app;
	const stop = () => {
		stopTree(app);
		shell.stop();
		process.exit(0);
	};
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	console.log(`strdltn: workbench ${shell.url}, engine page ${engineUrl}`);
	app = startElectron(electron, { engine: `${engineUrl}${options.query ? `?${options.query}` : ''}`, workbench: shell.url, userData: options.userData, debug: options.debug });
	app.on('exit', stop);
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) await main();
