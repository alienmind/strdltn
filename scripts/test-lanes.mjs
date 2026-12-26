// Runs steps of the integration test in several VS Code windows side by side:
//
//   pnpm test:lanes editor,mixerModel typing inlineScopes
//
// Each argument is a lane: its steps run in one window, in the order of STEPS in src/test/m0.ts, so steps that need each
// other go in one lane. It builds once; every window has its own profile, copy of the build, copy of the workspace,
// DevTools port and picture folder (`--isolated` of scripts/test-vscode.mjs). At most STRDLTN_TEST_WINDOWS windows (2)
// run at a time: steps that measure time or wait for sound fail on a loaded machine, more windows are not faster.
// Each lane's whole output goes to .strdltn/tmp/lanes/<n>.log, its pictures to .strdltn/tmp/lanes/<n>/.
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { finished } from 'node:stream/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const lanes = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
if (!lanes.length) throw new Error('No lanes: name the steps, for example `pnpm test:lanes typing rack,rackMore`');
// Two runs at once would share ports, logs and pictures, and mix up their answers.
for (const index of lanes.keys()) {
	const busy = await fetch(`http://127.0.0.1:${9539 + index}/json/version`).then(() => true, () => false);
	if (busy) throw new Error(`A test window of another run is open on port ${9539 + index}: wait for it to end`);
}
if (!process.argv.includes('--no-build')) execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), '--test'], { cwd: root, stdio: 'ignore' });
const out = join(root, '.strdltn', 'tmp', 'lanes');
mkdirSync(out, { recursive: true });

async function runLane(steps, index) {
	const log = join(out, `${index}.log`);
	const env = { ...process.env, STRDLTN_TEST_ONLY: steps, STRDLTN_TEST_PORT: String(9539 + index), STRDLTN_SHOTS_DIR: join(out, String(index)) };
	const child = spawn(process.execPath, [join(root, 'scripts/test-vscode.mjs'), '--quick', '--no-build', '--isolated'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
	const file = createWriteStream(log);
	child.stdout.pipe(file, { end: false });
	child.stderr.pipe(file, { end: false });
	await new Promise((done) => child.on('close', done));
	file.end();
	await finished(file);
	const checks = readFileSync(log, 'utf8').split('\nchecks:\n')[1];
	console.log(`\nlane ${index}: ${steps}\n${checks?.trim() ?? `no checks, see ${log}`}`);
	return !!checks && !/^FAIL|^steps that threw/m.test(checks);
}

const waiting = [...lanes.entries()];
const results = [];
const windows = Math.max(1, Number(process.env.STRDLTN_TEST_WINDOWS ?? 2));
await Promise.all(
	Array.from({ length: windows }, async () => {
		for (let next = waiting.shift(); next; next = waiting.shift()) results.push(await runLane(next[1], next[0]));
	}),
);
process.exit(results.every(Boolean) ? 0 : 1);
