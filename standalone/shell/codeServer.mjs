// The Code-OSS side of the shell: the VSCodium web server (reh-web) with the extension of this repo, behind the proxy
// on http://localhost:8800. Used by launch.mjs (Chrome) and by the standalone app (standalone/app/launch.mjs).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureServer, root, work } from './fetch.mjs';
import { startProxy } from './proxy.mjs';
import { configurationDefaults, productConfiguration, windowIndicator } from './settings.mjs';

export const PUBLIC_PORT = 8800;
const SERVER_PORT = 8799;

const dirs = {
	user: join(work, 'user-data'),
	server: join(work, 'server-data'),
	extensions: join(work, 'extensions'),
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

/** `env` is added to the server's environment, which the extension host inherits. */
function startServer(serverDir, folder, env) {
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
	const server = spawn(join(serverDir, 'node.exe'), args, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } });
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

// taskkill /T: the server forks the extension host and file watchers, which outlive a plain kill.
export function stopTree(child) {
	if (!child || child.exitCode !== null || child.pid === undefined) return;
	try {
		execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
	} catch (error) {
		console.warn(`taskkill ${child.pid}: ${error.message}`);
	}
}

/**
 * Starts the server and the proxy and waits until the workbench answers. Returns the workbench address and `stop()`.
 * The workbench reads a ?folder= value that starts with "/" as a path on the server.
 */
export async function startCodeServer(folder, env = {}) {
	const serverDir = await ensureServer();
	linkExtension();
	writeMachineSettings();
	const server = startServer(serverDir, folder, env);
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
	const url = `http://localhost:${PUBLIC_PORT}/?folder=${encodeURIComponent('/' + folder.replaceAll('\\', '/'))}`;
	return { url, server, stop };
}
