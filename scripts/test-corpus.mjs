// pnpm test:corpus: the corpus run of doc/CORPUS.md, every song of src/test/corpus/ and the template's songs as a
// control group, in test windows (step `corpus` of src/test/m0.ts). Not part of test:vscode.
//
// It builds once, then starts STRDLTN_CORPUS_WINDOWS windows (default 2) side by side, each on its own share of the
// songs, its own DevTools port and its own picture folder. Each song's JSON goes to .strdltn/tmp/corpus/<run>/
// (STRDLTN_CORPUS_RUN, default `run`); a song with a JSON already is skipped, so a run that stopped goes on where it
// was. At the end it writes summary.md beside them (scripts/corpus-summary.mjs).
//
// While another agent measures performance it holds MEASURING.lock in the folder above the repo: the run waits.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const lock = resolve(root, '..', 'MEASURING.lock');
// A lock older than an hour was left behind by a measurement that died.
while (existsSync(lock) && Date.now() - statSync(lock).mtimeMs < 60 * 60_000) {
	console.log(`corpus: ${lock} exists, waiting 2 minutes`);
	await new Promise((done) => setTimeout(done, 120_000));
}
execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), '--test'], { cwd: root, stdio: 'inherit' });

const run = process.env.STRDLTN_CORPUS_RUN ?? 'run';
const out = join(root, '.strdltn', 'tmp', 'corpus', run);
mkdirSync(out, { recursive: true });
const windows = Math.max(1, Number(process.env.STRDLTN_CORPUS_WINDOWS ?? 2));
const shards = Array.from({ length: windows }, (_, i) => {
	const env = {
		...process.env,
		STRDLTN_CORPUS_OUT: out,
		STRDLTN_CORPUS_SHARD: `${i}/${windows}`,
		STRDLTN_TEST_PORT: String(9439 + i),
		STRDLTN_SHOTS_DIR: join(root, '.strdltn', 'tmp', `shots-corpus-${i}`),
	};
	const child = spawn(process.execPath, [join(root, 'scripts/test-vscode.mjs'), '--corpus', '--no-build'], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
	return new Promise((done) => child.on('exit', done));
});
await Promise.all(shards);
execFileSync(process.execPath, [join(root, 'scripts/corpus-summary.mjs'), out], { cwd: root, stdio: 'inherit' });
