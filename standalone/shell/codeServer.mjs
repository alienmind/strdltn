// The Code-OSS side of the shell: the VSCodium web server (reh-web) with the extension of this repo, behind the proxy
// on http://localhost:8800. Used by launch.mjs (Chrome), by the standalone app's dev launcher (standalone/app/launch.mjs)
// and by the packaged app (standalone/app/packaged.mjs), which gives its own server and folders.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureServer, root, work } from './fetch.mjs';
import { startProxy } from './proxy.mjs';
import { configurationDefaults, productConfiguration, windowIndicator } from './settings.mjs';

export const PUBLIC_PORT = 8800;
const SERVER_PORT = 8799;

const devDirs = {
	user: join(work, 'user-data'),
	server: join(work, 'server-data'),
	extensions: join(work, 'extensions'),
};

// The extensions dir holds one junction to this repo, so a `pnpm build` is picked up on
// the next window reload without packaging a .vsix.
function linkExtension() {
	mkdirSync(devDirs.extensions, { recursive: true });
	const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
	const link = join(devDirs.extensions, `${manifest.publisher}.${manifest.name}-${manifest.version}`);
	if (!existsSync(join(root, 'dist', 'extension.cjs'))) console.warn('dist/extension.cjs is missing: run pnpm build first');
	if (existsSync(link)) return;
	if (process.platform === 'win32') execFileSync('cmd.exe', ['/d', '/c', 'mklink', '/J', link, root], { stdio: 'ignore' });
	else symlinkSync(root, link, 'dir');
}

// Machine settings reach the extension host too; the workbench gets the same values as
// configurationDefaults through the proxy, which also covers the application-scoped ones.
function writeMachineSettings(dirs) {
	const machine = join(dirs.server, 'data', 'Machine');
	mkdirSync(machine, { recursive: true });
	writeFileSync(join(machine, 'settings.json'), JSON.stringify(configurationDefaults, null, '\t'));
}

/**
 * `env` is added to the server's environment, which the extension host inherits. `log` is a file descriptor for the
 * server's output (the packaged app has no terminal). Off Windows the server leads a process group of its own, so
 * stopTree can end the extension host and the file watchers with it.
 */
function startServer(serverDir, folder, env, dirs, log) {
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
	const node = join(serverDir, process.platform === 'win32' ? 'node.exe' : 'node');
	const output = log ?? 'inherit';
	const server = spawn(node, args, { stdio: ['ignore', output, output], env: { ...process.env, ...env }, detached: process.platform !== 'win32' });
	server.on('exit', (code) => console.log(`server exited (${code})`));
	return server;
}

export async function waitUntilAnswers(url, seconds = 30) {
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

// taskkill /T, or the process group elsewhere: the server forks the extension host and file watchers, which outlive a
// plain kill. A child that leads no group of its own (Electron from launch.mjs) gets a plain kill.
export function stopTree(child) {
	if (!child || child.exitCode !== null || child.pid === undefined) return;
	try {
		if (process.platform === 'win32') execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
		else process.kill(-child.pid, 'SIGTERM');
	} catch (error) {
		console.warn(`stopping ${child.pid}: ${error.message}`);
		child.kill();
	}
}

/** The dev layout: the server under .strdltn/tmp/standalone/ and a link to this repo as the extension. */
async function devLayout() {
	const serverDir = await ensureServer();
	linkExtension();
	return { serverDir, dirs: devDirs };
}

/**
 * Starts the server and the proxy and waits until the workbench answers. Returns the workbench address and `stop()`.
 * `layout` is `{ serverDir, dirs: { user, server, extensions }, log }` with the extension already in
 * `dirs.extensions`; without it, the dev layout. The workbench reads a ?folder= value that starts with "/" as a path
 * on the server.
 */
export async function startCodeServer(folder, env = {}, layout = undefined) {
	const { serverDir, dirs, log } = layout ?? (await devLayout());
	writeMachineSettings(dirs);
	const server = startServer(serverDir, folder, env, dirs, log);
	const proxy = await startProxy({ publicPort: PUBLIC_PORT, upstreamPort: SERVER_PORT, options: { productConfiguration, configurationDefaults, windowIndicator } });
	const stop = () => {
		stopTree(server);
		proxy.close();
	};
	try {
		await waitUntilAnswers(`http://127.0.0.1:${PUBLIC_PORT}/version`);
	} catch (error) {
		stop();
		throw error;
	}
	const path = folder.replaceAll('\\', '/');
	const url = `http://localhost:${PUBLIC_PORT}/?folder=${encodeURIComponent(path.startsWith('/') ? path : '/' + path)}`;
	return { url, server, stop };
}
