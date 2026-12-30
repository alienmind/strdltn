// Builds the two web pages as folders of static files for any web server. dist-web/ is the web editor (src/web): the
// views of the extension in one page and its host code in a worker (src/host/web). dist-play/ is the small page that only
// plays a song (src/web/play). `pnpm build` does not run it, and nothing of it goes into the .vsix.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { demoSong } from '../src/web/demoSong.ts';
import { writeFunctions } from './functions.mjs';
import { writeApp } from './web/app.mjs';
import { projectModules } from './web/project.mjs';
import { scopeCss, wrapScript } from './web/scope.mjs';

const TOOL = 'dist-web';
const PLAY = 'dist-play';
const stamp = execFileSync('git', ['describe', '--tags', '--always', '--dirty'], { encoding: 'utf8' }).trim();
const node = (name) => resolve(`src/host/web/node/${name}.ts`);
const NODE = { path: 'path', os: 'system', fs: 'system', 'fs/promises': 'system', child_process: 'system', http: 'system', url: 'system', crypto: 'crypto', zlib: 'zlib', worker_threads: 'threads' };
const nodeAliases = Object.fromEntries(Object.entries(NODE).map(([name, file]) => [`node:${name}`, node(file)]));

const shared = {
	bundle: true,
	minify: !process.argv.includes('--dev'),
	platform: 'browser',
	// ESM, as in the extension: Hydra comes from a CDN with import().
	format: 'esm',
	target: 'es2022',
	loader: { '.ttf': 'file', '.webp': 'dataurl' },
	assetNames: '[name]',
	logLevel: 'warning',
	// It names the web's side of the model for `#host`.
	tsconfig: 'tsconfig.web.json',
};

for (const out of [TOOL, PLAY]) {
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out);
	cpSync('media/icon.png', `${out}/icon.png`);
	cpSync('LICENSE', `${out}/LICENSE.txt`);
	cpSync('THIRD-PARTY-NOTICES.txt', `${out}/THIRD-PARTY-NOTICES.txt`);
}

/** A view of the extension: its script takes the page it works on as an argument, and its CSS counts inside its element. */
async function buildView([name, entry]) {
	const { outputFiles } = await build({ ...shared, entryPoints: { [name]: entry }, outdir: TOOL, format: name === 'webview' ? 'esm' : 'iife', write: false });
	for (const { path, contents, text } of outputFiles) writeFileSync(path, path.endsWith('.js') ? wrapScript(text) : path.endsWith('.css') ? scopeCss(name, text) : contents);
}

const VIEWS = { webview: 'src/webview/main.ts', browser: 'src/browser/main.ts', mixer: 'src/mixer/main.ts', devices: 'src/devices/main.ts', gallery: 'src/gallery/main.ts', welcome: 'src/welcome/main.ts', screen: 'src/screen/main.ts' };
const WORKLETS = { 'vibe-worklet': 'src/webview/vibe/worklet.ts', 'fm1-worklet': 'src/webview/fm1/worklet.ts', 'recorder-worklet': 'src/webview/recorderWorklet.ts' };

/** The host code of the extension, with src/host/web behind `#host` and stand-ins for what it asks of Node. */
const hostBuild = (name, entry, extra = {}) =>
	build({
		...shared,
		entryPoints: { [name]: entry },
		outdir: TOOL,
		format: 'iife',
		inject: [node('globals')],
		alias: { ...nodeAliases, ...extra },
		define: { __BUILD__: JSON.stringify(stamp) },
		plugins: [projectModules(TOOL)],
	});

await Promise.all([
	...Object.entries(VIEWS).map(buildView),
	build({ ...shared, entryPoints: WORKLETS, outdir: TOOL, format: 'iife' }),
	hostBuild('worker', 'src/host/web/worker.ts'),
	hostBuild('preview-worker', 'src/host/web/previewWorker.ts', { 'node:worker_threads': node('thread') }),
	build({ ...shared, entryPoints: { editor: 'src/web/main.ts' }, outdir: TOOL, plugins: [projectModules(TOOL)] }),
	build({ ...shared, entryPoints: { editor: 'src/web/play/main.ts' }, outdir: PLAY }),
	writeFunctions(TOOL),
]);

cpSync('media', `${TOOL}/media`, { recursive: true });
mkdirSync(`${TOOL}/welcome`);
for (const [from, to] of [
	['doc/manual/editor.png', 'play.png'],
	['doc/screenshot-browser.png', 'find.png'],
	['doc/screenshot-music.png', 'mix.png'],
	['doc/screenshot-devices.png', 'devices.png'],
	['doc/screenshot-hydra.png', 'midi.png'],
	['doc/screenshot-stage.png', 'render.png'],
])
	cpSync(from, `${TOOL}/welcome/${to}`);
cpSync('src/devices/machines/CREDITS.txt', `${TOOL}/MACHINE-PHOTOS.txt`);
cpSync('src/web/index.html', `${TOOL}/index.html`);
await writeApp(TOOL, shared);
cpSync('src/web/play/index.html', `${PLAY}/index.html`);
mkdirSync(`${PLAY}/songs`);
cpSync(`strdltn-template/${demoSong((name) => existsSync(`strdltn-template/${name}`))}`, `${PLAY}/songs/demo.strudel`);
for (const name of ['index.html', 'editor.js']) for (const out of [TOOL, PLAY]) readFileSync(`${out}/${name}`);
