// Builds the two web pages as folders of static files for any web server. dist-web/ is the web editor (src/web): the
// views of the extension in one page and its host code in a worker (src/host/web). dist-play/ is the small page that only
// plays a song (src/web/play). dist-relay/ is the server between the web editor and GitHub (src/gitRelay). `pnpm build` does not run it, and nothing of it goes into the .vsix.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { demoText, writeContent } from './content.mjs';
import { writeFunctions } from './functions.mjs';
import { writeApp } from './web/app.mjs';
import { projectModules } from './web/project.mjs';
import { scopeCss, wrapScript } from './web/scope.mjs';

const TOOL = 'dist-web';
const PLAY = 'dist-play';
const RELAY = 'dist-relay';
const stamp = execFileSync('git', ['describe', '--tags', '--always', '--dirty'], { encoding: 'utf8' }).trim();

/** The address of a relay to GitHub (src/gitRelay), for a page with git: `STRDLTN_GIT_RELAY=https://git.example.com`. */
const relay = process.env.STRDLTN_GIT_RELAY;
if (relay && new URL(relay).origin !== relay) throw new Error('STRDLTN_GIT_RELAY is an address without a path');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const shared = {
	bundle: true,
	minify: !process.argv.includes('--dev'),
	platform: 'browser',
	// ESM, as in the extension: Hydra comes from a CDN with import().
	format: 'esm',
	target: 'es2022',
	loader: { '.ttf': 'file', '.webp': 'file' },
	assetNames: '[name]',
	logLevel: 'warning',
	// It names the web's side of the model for `#host`.
	tsconfig: 'tsconfig.web.json',
};

for (const out of [TOOL, PLAY, RELAY]) {
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out);
	if (out === RELAY) continue;
	cpSync('media/icon.png', `${out}/icon.png`);
	cpSync('LICENSE', `${out}/LICENSE.txt`);
	cpSync('THIRD-PARTY-NOTICES.txt', `${out}/THIRD-PARTY-NOTICES.txt`);
}

/** A view of the extension: its script takes the page it works on as an argument, and its CSS counts inside its element. */
async function buildView([name, entry]) {
	const { outputFiles } = await build({ ...shared, entryPoints: { [name]: entry }, outdir: TOOL, format: name === 'webview' ? 'esm' : 'iife', write: false });
	for (const { path, contents, text } of outputFiles) writeFileSync(path, path.endsWith('.js') ? wrapScript(text) : path.endsWith('.css') ? scopeCss(name, text) : contents);
}

const VIEWS = { webview: 'src/webview/main.ts', browser: 'src/browser/main.ts', mixer: 'src/mixer/main.ts', devices: 'src/devices/main.ts', gallery: 'src/gallery/main.ts', welcome: 'src/welcome/main.ts', screen: 'src/screen/main.ts', surface: 'src/surface/main.ts' };
const WORKLETS = { 'vibe-worklet': 'src/webview/vibe/worklet.ts', 'fm1-worklet': 'src/webview/fm1/worklet.ts', 'recorder-worklet': 'src/webview/recorderWorklet.ts' };

/** The host code of the extension, with src/host/web behind `#host` and nothing behind `#desktop`. */
const hostBuild = (name, entry) =>
	build({
		...shared,
		entryPoints: { [name]: entry },
		outdir: TOOL,
		format: 'iife',
		define: { __BUILD__: JSON.stringify(stamp) },
		plugins: [projectModules(TOOL)],
	});

await Promise.all([
	...Object.entries(VIEWS).map(buildView),
	build({ ...shared, entryPoints: WORKLETS, outdir: TOOL, format: 'iife' }),
	hostBuild('worker', 'src/host/web/worker.ts'),
	hostBuild('preview-worker', 'src/host/web/previewWorker.ts'),
	build({ ...shared, entryPoints: { editor: 'src/web/main.ts' }, outdir: TOOL, define: { __BUILD__: JSON.stringify(stamp), __VERSION__: JSON.stringify(version) }, plugins: [projectModules(TOOL)] }),
	build({ ...shared, entryPoints: { editor: 'src/web/play/main.ts' }, outdir: PLAY, define: { __BUILD__: JSON.stringify(stamp) } }),
	// One file with no import, as a Worker of Cloudflare takes it.
	build({ ...shared, entryPoints: { 'git-relay': 'src/gitRelay/worker.ts' }, outdir: RELAY, minify: false }),
	writeFunctions(TOOL),
]);

writeContent(TOOL);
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
cpSync('src/ui/machines/CREDITS.txt', `${TOOL}/MACHINE-PHOTOS.txt`);
const page = readFileSync('src/web/index.html', 'utf8');
writeFileSync(`${TOOL}/index.html`, relay ? page.replace('<head>', `<head>\n<meta name="git-relay" content="${relay}">`) : page);
await writeApp(TOOL, shared);
cpSync('src/web/play/index.html', `${PLAY}/index.html`);
mkdirSync(`${PLAY}/songs`);
writeFileSync(`${PLAY}/songs/demo.strudel`, demoText());
for (const name of ['index.html', 'editor.js']) for (const out of [TOOL, PLAY]) readFileSync(`${out}/${name}`);
