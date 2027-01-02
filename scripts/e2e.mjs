// The end-to-end tests in parts that run side by side on GitHub (.github/workflows/e2e.yml), a machine each:
//
//   node scripts/e2e.mjs            the names of the parts, as JSON for the matrix of the workflow
//   node scripts/e2e.mjs rack       one part, here
//
// A part of the integration test is a slice of STEPS (src/test/m0.ts) in its order, since a step may need what the one
// before it left. Each opens the demo first (`editor`).
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const STEP_PARTS = {
	mixer: ['mixerModel', 'controls', 'mixerPlaces', 'mixerButtons', 'controlsEdits', 'dropRelay', 'panels', 'arrangement'],
	clips: ['controlSurfaces', 'quantize', 'clipEditors', 'partClips', 'sessionClips', 'clipReading', 'midiClips', 'songSplit'],
	live: ['liveArm', 'automation', 'macros', 'batchB', 'tutorial', 'tour'],
	rack: ['rack', 'rackMore', 'rackComponents', 'rackPictures', 'rackDevices', 'rackShared'],
	editing: ['typing', 'inlineScopes', 'handControls', 'editorFeatures', 'gesturesDevices', 'stepsRows', 'gesturesViews', 'browser'],
	engine: ['transport', 'idle', 'audio', 'enginePage', 'nativeEditor', 'oneEngine', 'unsavedSong', 'hostContract'],
	downloads: ['plugins', 'packs', 'packImport', 'firmware'],
	files: ['files', 'docShots'],
};

/** The scripts of a part, one after the other. */
const vscode = (steps) => ({ build: ['scripts/build.mjs', '--test'], runs: [['scripts/test-vscode.mjs', '--no-build', ...(steps ? [] : ['--no-folder'])]], env: steps ? { STRDLTN_TEST_ONLY: ['editor', ...steps].join() } : {} });
const PARTS = {
	...Object.fromEntries(Object.entries(STEP_PARTS).map(([name, steps]) => [name, vscode(steps)])),
	'no-folder': vscode(),
	web: { build: ['scripts/build-web.mjs'], runs: ['tool', 'phone', 'app', 'git', 'play'].map((page) => ['scripts/test-web.mjs', page]), env: {} },
};

function run(name) {
	const part = PARTS[name];
	if (!part) throw new Error(`No part ${name}: ${Object.keys(PARTS).join(', ')}`);
	execFileSync(process.execPath, part.build, { stdio: 'inherit' });
	// A run that fails does not hide the next one.
	const failed = part.runs.filter((args) => spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...part.env } }).status !== 0);
	for (const args of failed) console.error(`failed: node ${args.join(' ')}`);
	process.exitCode = failed.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const [name] = process.argv.slice(2);
	if (name) run(name);
	else console.log(JSON.stringify(Object.keys(PARTS)));
}
