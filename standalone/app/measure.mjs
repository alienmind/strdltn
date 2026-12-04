// Measures the whole standalone app: starts it (launch.mjs, with DevTools), opens a song in the workbench, presses
// Play through the command palette as a hand would (or posts the song to the engine with --play=post), measures the
// audio for N bars with the engine page's probe, and samples CPU and memory of every process of the app mid-song.
// Prints one JSON result and ends the app. `--sample-seconds=0` skips the sampler (it disturbs a run on two cores).
//
//   node standalone/app/measure.mjs <song.strudel> [folder] [--bars=64] [--play=extension|post] [--sample-seconds=10]
//        [--query=visuals=0]
//
// Meant to run under `start /affinity <mask>`: the app inherits the affinity of this process.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { root } from '../shell/fetch.mjs';
import { Page, waitForTarget } from './cdp.mjs';
import { DEBUG_PORT } from './launch.mjs';
import { sampleApp } from './processes.mjs';

/** The engine page's address with its token, given to the app (launch.mjs) so that this script can drive it too. */
const ENGINE = `http://127.0.0.1:8801/${randomBytes(24).toString('base64url')}`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function parseArgs(argv) {
	const options = { song: undefined, folder: join(root, 'strdltn-template'), bars: 64, play: 'extension', sampleSeconds: 10, query: '' };
	for (const arg of argv) {
		const [key, value = ''] = arg.startsWith('--') ? arg.slice(2).split(/=(.*)/s) : ['', arg];
		if (!key && options.song) options.folder = resolve(value);
		else if (!key) options.song = resolve(value);
		else if (key === 'bars') options.bars = Number(value);
		else if (key === 'play') options.play = value;
		else if (key === 'sample-seconds') options.sampleSeconds = Number(value);
		else if (key === 'query') options.query = value;
		else throw new Error(`unknown option --${key}`);
	}
	if (!options.song) throw new Error('usage: node standalone/app/measure.mjs <song.strudel> [folder] [--bars=64] [--play=extension|post]');
	return options;
}

const engineState = () => fetch(`${ENGINE}/state`).then((response) => (response.ok ? response.json() : undefined), () => undefined);

async function until(what, test, seconds) {
	for (let i = 0; i < seconds * 4; i++) {
		const value = await test();
		if (value) return value;
		await sleep(250);
	}
	throw new Error(`${what}: not after ${seconds} s`);
}

/** The app, its log lines, and the renderer pids main.mjs prints. */
function startApp(options) {
	const args = [join(root, 'standalone', 'app', 'launch.mjs'), options.folder, '--debug', `--user-data=${options.userData}`, ...(options.query ? [`--query=${options.query}`] : [])];
	const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, STRDLTN_ENGINE_URL: `${ENGINE}/` } });
	const roles = new Map();
	const read = (chunk) => {
		for (const match of String(chunk).matchAll(/strdltn: (\w+) renderer pid (\d+)/g)) roles.set(Number(match[2]), match[1]);
	};
	child.stdout.on('data', read);
	child.stderr.on('data', read);
	return { child, roles };
}

/** Opens the song in the workbench and presses Play there; true once the engine page plays. */
async function playFromExtension(options) {
	const workbench = await waitForTarget(DEBUG_PORT, (t) => t.type === 'page' && t.url.startsWith('http://localhost:8800/'), 90);
	// The extension activates and draws its side bar after the page loads; nothing reports it to the protocol.
	await sleep(8000);
	const page = await Page.open(workbench);
	try {
		await page.openFile(options.song);
		await waitForTarget(DEBUG_PORT, (t) => t.url.includes('extensionId=alienmind.strdltn') && !t.url.includes('purpose=webviewView'), 60);
		// The editor's page loads Strudel and its sounds after the frame appears.
		await sleep(6000);
		for (let attempt = 0; attempt < 3; attempt++) {
			await page.command('strdltn: Play / Update');
			const playing = await until('play', async () => (await engineState())?.started, 20).catch(() => false);
			if (playing) return Date.now();
		}
		throw new Error('the engine page did not start after Play in the workbench');
	} finally {
		page.close();
	}
}

async function playByPost(options) {
	await waitForTarget(DEBUG_PORT, (t) => t.type === 'page' && t.url.startsWith('http://localhost:8800/'), 90);
	const answer = await fetch(`${ENGINE}/play`, { method: 'POST', body: await readFile(options.song, 'utf8') }).then((r) => r.json());
	if (!answer.ok) throw new Error(`play: ${JSON.stringify(answer)}`);
	return Date.now();
}

async function measure(options, app, launched) {
	await until('engine page', async () => (await engineState())?.booted, 120);
	const playedAt = options.play === 'post' ? await playByPost(options) : await playFromExtension(options);
	const state = await engineState();
	const probe = fetch(`${ENGINE}/measure?bars=${options.bars}`, { method: 'POST' }).then((response) => response.json());
	const result = { song: options.song, play: options.play, query: options.query, secondsFromLaunchToPlay: (playedAt - launched) / 1000, roles: Object.fromEntries([...app.roles].map(([pid, role]) => [role, pid])) };
	// The sampler is PowerShell under the same affinity as the app: on two cores it disturbs what it measures.
	if (!options.sampleSeconds) return { ...result, measurement: await probe };
	// Mid-song: half the bars, less half the sampling window.
	await sleep(Math.max(0, (options.bars / 2 / state.cps - options.sampleSeconds / 2) * 1000));
	const sample = await sampleApp({ seconds: options.sampleSeconds, roles: app.roles, launcherPid: app.child.pid, threadPids: [...app.roles.keys()] });
	return { ...result, measurement: await probe, sample };
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	// A new profile each run: no editors restored from the last one, and Electron's first-launch work as for a new user.
	options.userData = await mkdtemp(join(tmpdir(), 'strdltn-app-'));
	const launched = Date.now();
	const app = startApp(options);
	const end = () => {
		if (app.child.exitCode === null) execFileSync('taskkill.exe', ['/pid', String(app.child.pid), '/t', '/f'], { stdio: 'ignore' });
	};
	process.on('SIGINT', () => (end(), process.exit(130)));
	try {
		console.log(JSON.stringify(await measure(options, app, launched), null, '\t'));
	} catch (error) {
		console.error(`measure: ${error?.stack ?? error}`);
		process.exitCode = 1;
	} finally {
		end();
		await removeProfile(options.userData);
	}
}

/** The profile is locked until Electron's last process is gone: a few tries. */
async function removeProfile(dir) {
	for (let attempt = 0; attempt < 10; attempt++) {
		try {
			return await rm(dir, { recursive: true, force: true });
		} catch (error) {
			if (attempt === 9) console.error(`profile not removed: ${dir}: ${error.message}`);
			await sleep(500);
		}
	}
}

await main();
