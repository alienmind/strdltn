// The packaged app (scripts/standalone-package.mjs) has no launcher: Electron's main process starts the VSCodium server
// and the proxy itself. Everything it ships sits in Electron's resources folder, which may be read-only (an app bundle
// on macOS, a folder under Program Files); everything it writes goes to the OS's app-data place or to the music folder.
//
//   resources/server/     the VSCodium web server of this platform, trimmed, with its own node
//   resources/extension/  the extension as the .vsix holds it
//   resources/songs/      the template songs, copied to Documents/strdltn on the first run
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startCodeServer } from '../shell/codeServer.mjs';
import { newEngineUrl } from './engineUrl.mjs';

/**
 * The extension goes into the user's extensions folder under its id and version, and older copies go away. The server
 * may write beside the extensions it finds, so it gets a folder of its own and not the resources folder.
 */
function installExtension(source, extensionsDir) {
	const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
	const prefix = `${manifest.publisher}.${manifest.name}-`;
	const target = join(extensionsDir, prefix + manifest.version);
	mkdirSync(extensionsDir, { recursive: true });
	for (const name of readdirSync(extensionsDir)) {
		if (name.startsWith(prefix) && join(extensionsDir, name) !== target) rmSync(join(extensionsDir, name), { recursive: true, force: true });
	}
	if (!existsSync(join(target, 'package.json'))) cpSync(source, target, { recursive: true });
}

/** The music folder: the one on the command line, else Documents/strdltn, filled with the template songs once. */
function musicFolder(argv, songs, documents) {
	const given = argv.slice(1).find((value) => !value.startsWith('-'));
	if (given) return resolve(given);
	const folder = join(documents, 'strdltn');
	if (!existsSync(folder)) cpSync(songs, folder, { recursive: true });
	return folder;
}

/**
 * Starts the server and the proxy for the packaged app. `paths` are Electron's: `resources` (process.resourcesPath),
 * `userData` and `documents`. Returns the two addresses the windows open and `stop()`.
 */
export async function startPackaged(argv, paths) {
	const data = paths.userData;
	const dirs = { user: join(data, 'server', 'user-data'), server: join(data, 'server', 'server-data'), extensions: join(data, 'extensions') };
	installExtension(join(paths.resources, 'extension'), dirs.extensions);
	const folder = musicFolder(argv, join(paths.resources, 'songs'), paths.documents);
	mkdirSync(join(data, 'logs'), { recursive: true });
	const log = openSync(join(data, 'logs', 'server.log'), 'w');
	const engine = newEngineUrl();
	const shell = await startCodeServer(folder, { STRDLTN_ENGINE_URL: engine }, { serverDir: join(paths.resources, 'server'), dirs, log });
	return { engine, workbench: shell.url, stop: shell.stop };
}
