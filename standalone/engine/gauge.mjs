// The gauge: starts the extension's engine server (src/extension/engineServer.ts, run by Node as TypeScript), opens the engine page in an installed Chrome as an app window (or in the
// standalone app's Electron with --host=electron), plays a song, optionally measures it with the audio probe, prints
// one JSON result, and ends every process it started.
//
//   node standalone/engine/gauge.mjs <song.strudel> [--bars=64] [--seconds=8] [--visuals=0|1] [--threads]
//        [--screenshot=<file.png>] [--debug-port=9333] [--port=8801] [--browser=<chrome.exe>] [--build]
//        [--host=chrome|electron]
//
// Meant to run under `start /affinity <mask>`: the browser inherits the affinity of this process.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureElectron } from '../app/fetch.mjs';
import { startElectron } from '../app/launch.mjs';
import { closeBrowser, findBrowser, launchBrowser, makeProfile, rendererThreads, screenshot } from './browser.mjs';
import { EngineServer } from '../../src/extension/engineServer.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_PORT = 8801;
const BOOT_TIMEOUT_MS = 90_000;
/** How long the song plays before the thread names are read: the AudioWorklet thread starts with the first sound. */
const THREADS_AFTER_MS = 3000;

function parseArgs(argv) {
	const options = { host: 'chrome', song: undefined, wait: 0, flags: [], profile: undefined, query: '', bars: 0, seconds: 8, visuals: true, threads: false, screenshot: undefined, debugPort: 0, port: DEFAULT_PORT, browser: undefined, build: false };
	for (const arg of argv) {
		const [key, value = ''] = arg.startsWith('--') ? arg.slice(2).split(/=(.*)/s) : ['', arg];
		if (!key) options.song = value;
		// Commas, not ampersands: `cmd /c` would split the line at an ampersand.
		else if (key === 'query') options.query = value.replaceAll(',', '&');
		else if (key === 'profile') options.profile = resolve(value);
		else if (key === 'host') options.host = value;
		else if (key === 'flag') options.flags.push(value);
		else if (key === 'wait') options.wait = Number(value);
		else if (key === 'bars') options.bars = Number(value);
		else if (key === 'seconds') options.seconds = Number(value);
		else if (key === 'visuals') options.visuals = value !== '0';
		else if (key === 'threads') options.threads = true;
		else if (key === 'screenshot') options.screenshot = resolve(value);
		else if (key === 'debug-port') options.debugPort = Number(value);
		else if (key === 'port') options.port = Number(value);
		else if (key === 'browser') options.browser = value;
		else if (key === 'build') options.build = true;
		else throw new Error(`unknown option --${key}`);
	}
	if (!options.song) throw new Error('usage: node standalone/engine/gauge.mjs <song.strudel> [--bars=N] [--visuals=0|1] ...');
	if (options.screenshot && !options.debugPort) options.debugPort = 9333;
	if (!['chrome', 'electron'].includes(options.host)) throw new Error(`--host is chrome or electron, not ${options.host}`);
	return options;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Everything the run started, ended in reverse order; once, also on Ctrl+C. */
class Run {
	server;
	browser;
	profile;
	keepProfile = false;
	closing;

	close() {
		this.closing ??= (async () => {
			await closeBrowser(this.browser, this.profile, this.keepProfile).catch((error) => console.error(`browser not closed: ${error.message}`));
			await this.server?.close();
		})();
		return this.closing;
	}
}

async function play(run, options, result) {
	const code = await readFile(options.song, 'utf8');
	await sleep(options.wait * 1000);
	result.play = await run.server.play(code);
	if (!result.play?.ok) return;
	if (options.threads) {
		await sleep(THREADS_AFTER_MS);
		const threads = await rendererThreads(run.profile);
		result.audioThreads = threads.filter((thread) => /audio/i.test(thread.name));
		result.rendererPids = [...new Set(threads.map((thread) => thread.pid))];
	}
	if (options.bars > 0) result.measurement = await run.server.measure(options.bars);
	else await sleep(options.seconds * 1000);
	if (options.screenshot) {
		await mkdir(dirname(options.screenshot), { recursive: true });
		await writeFile(options.screenshot, await screenshot(options.debugPort, run.server.url));
		result.screenshot = options.screenshot;
	}
}

/** Chrome as an app window, or Electron with only the engine window, as the standalone app opens it. */
async function openPage(options, profile, url) {
	if (options.host === 'chrome') return launchBrowser({ path: findBrowser(options.browser), profile, url, debugPort: options.debugPort, flags: options.flags });
	return startElectron(await ensureElectron(), { engine: url, userData: profile, debug: options.debugPort || false });
}

async function gauge(run, options) {
	if (options.build || !existsSync(resolve(ROOT, 'dist/engine.js'))) execFileSync(process.execPath, [resolve(ROOT, 'scripts/build.mjs')], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
	// No workspace files: the song's packs come from GitHub, as for anybody who pastes the song elsewhere.
	run.server = new EngineServer({ port: options.port, token: randomBytes(24).toString('base64url'), pageDir: resolve(ROOT, 'dist'), roots: () => [] });
	const page = await run.server.listen();
	const origin = new URL(page).origin;
	run.keepProfile = !!options.profile;
	run.profile = await makeProfile(origin, options.profile);
	const url = `${page}?visuals=${options.visuals ? 1 : 0}${options.query ? `&${options.query}` : ''}`;
	const started = Date.now();
	run.browser = await openPage(options, run.profile, url);
	if (!(await run.server.channel.waitForBoot(BOOT_TIMEOUT_MS))) throw new Error(`no engine page booted in ${BOOT_TIMEOUT_MS} ms`);
	const result = { song: resolve(options.song), host: options.host, visuals: options.visuals, bootMs: Date.now() - started };
	await play(run, options, result);
	result.state = await run.server.state();
	await run.server.stop();
	return result;
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	const run = new Run();
	const interrupted = () => run.close().then(() => process.exit(130));
	process.on('SIGINT', interrupted);
	process.on('SIGTERM', interrupted);
	process.on('SIGBREAK', interrupted);
	try {
		const result = await gauge(run, options);
		console.log(JSON.stringify(result, null, '\t'));
	} catch (error) {
		console.error(`gauge: ${error?.stack ?? error}`);
		process.exitCode = 1;
	} finally {
		await run.close();
	}
}

await main();
