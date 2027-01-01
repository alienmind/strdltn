// Builds the bundles: the extension host (Node, CommonJS), its MIDI worker thread, the webview of the editor and the stage, the Browser view, the Mixer view, the Devices view, the Arrangement view (the clip editor is a popup of the editor's webview), the firmware screen popup, and the firmware worklet (browser).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { context } from 'esbuild';
import { writeContent } from './content.mjs';
import { writeFunctions } from './functions.mjs';
import { USB_BINARY_ENV } from '../src/shared/nativeBinaries.ts';
import { copyNative } from './native.mjs';

// A production build writes no source maps. Without this, maps from an earlier
// development build would stay in dist/ and end up in the .vsix.
rmSync('dist', { recursive: true, force: true });

// Baked into the extension so that the Output channel can say which build is running:
// the promoted one in your own editor, or work in progress in a development host.
let stamp = 'unknown';
try {
	stamp = execFileSync('git', ['describe', '--tags', '--always', '--dirty'], { encoding: 'utf8' }).trim();
} catch {
	// Built from a source archive without git.
}

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');

/** In the MIDI workers, @julusian/midi loads its binary from the path the host gives (src/desktop/midiLoader.ts). */
const midiLoader = {
	name: 'midi-loader',
	setup(build) {
		build.onResolve({ filter: /load-native\.js$/ }, (args) => (/[\\/]@julusian[\\/]midi[\\/]/.test(args.importer) ? { path: resolve('src/desktop/midiLoader.ts') } : undefined));
	},
};

/** In the thread of a Push's screen, node-usb loads its binary from the path the host gives, not from beside the bundle. */
const usbLoader = {
	name: 'usb-loader',
	setup(build) {
		build.onLoad({ filter: /[\\/]usb[\\/]dist[\\/]usb[\\/]bindings\.js$/ }, () => ({ contents: `module.exports = require(process.env.${USB_BINARY_ENV});`, loader: 'js' }));
	},
};

const shared = {
	bundle: true,
	sourcemap: !production,
	minify: production,
	logLevel: 'info',
	// The font of the devices (src/ui/fonts) and the small photos of the drum machines (src/ui/machines) are copied beside
	// the CSS that names them.
	loader: { '.ttf': 'file', '.webp': 'file' },
	assetNames: '[name]',
};

const builds = [
	{
		...shared,
		entryPoints: ['src/host/vscode/main.ts'],
		outfile: 'dist/extension.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		external: ['vscode'],
		define: { __BUILD__: JSON.stringify(stamp) },
	},
	{
		...shared,
		// The thread that owns the MIDI ports (src/extension/midi.ts). The JavaScript of @julusian/midi is bundled; its
		// binary is dist/native/midi-<platform>-<arch>.node, from the fork's release (scripts/native.mjs).
		entryPoints: ['src/desktop/midi-worker.ts'],
		outfile: 'dist/midi-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		plugins: [midiLoader],
	},
	{
		...shared,
		// Worker thread for flashing .fwsc firmware to M-VAVE FM-1 hardware over USB-MIDI SysEx.
		entryPoints: ['src/desktop/fm1-flash-worker.ts'],
		outfile: 'dist/fm1-flash-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		plugins: [midiLoader],
	},
	{
		...shared,
		// The thread that draws and sends the screen of a Push (src/extension/surfaceScreen.ts).
		entryPoints: ['src/desktop/display-worker.ts'],
		outfile: 'dist/display-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		plugins: [usbLoader],
	},
	{
		...shared,
		// The thread that runs a firmware for the picture of its display (src/extension/previews.ts).
		entryPoints: ['src/desktop/preview-worker.ts'],
		outfile: 'dist/preview-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
	},
	{
		...shared,
		entryPoints: ['src/webview/main.ts'],
		outfile: 'dist/webview.js',
		platform: 'browser',
		// ESM so that upstream `import(src)` (Hydra from a CDN) and `import.meta.url` keep working.
		format: 'esm',
		target: 'es2022',
	},
	{
		...shared,
		// The engine page, served by the extension host to VS Code's integrated browser (src/desktop/engineServer.ts).
		// Its CSS is imported by main.ts and lands in dist/engine.css.
		entryPoints: ['src/engine/main.ts'],
		outfile: 'dist/engine.js',
		platform: 'browser',
		// ESM for the same reason as the webview's: Hydra from a CDN with import().
		format: 'esm',
		target: 'es2022',
	},
	{
		...shared,
		// The Browser view in the side bar. Its CSS is imported by main.ts and lands in dist/browser.css.
		entryPoints: ['src/browser/main.ts'],
		outfile: 'dist/browser.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The Mixer view in the bottom panel. Its CSS lands in dist/mixer.css.
		entryPoints: ['src/mixer/main.ts'],
		outfile: 'dist/mixer.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The Devices view in the bottom panel: a panel per firmware that plays. Its CSS lands in dist/devices.css.
		entryPoints: ['src/devices/main.ts'],
		outfile: 'dist/devices.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The firmware screen popup, opened from the Firmware category of the Library. Its CSS lands in dist/screen.css.
		entryPoints: ['src/screen/main.ts'],
		outfile: 'dist/screen.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The Full-Screen Synths Gallery editor tab. Its CSS lands in dist/gallery.css.
		entryPoints: ['src/gallery/main.ts'],
		outfile: 'dist/gallery.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The virtual Push in a tab. Its CSS lands in dist/surface.css.
		entryPoints: ['src/surface/main.ts'],
		outfile: 'dist/surface.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The First-Install Welcome Screen editor tab. Its CSS lands in dist/welcome.css.
		entryPoints: ['src/welcome/main.ts'],
		outfile: 'dist/welcome.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The audio probe alone, pasted into the console of upstream Strudel's page to compare with `strdltn: Measure
		// audio`. Shipped in the .vsix: `strdltn: Copy the audio probe for the browser` puts it on the clipboard.
		entryPoints: ['src/webview/audioProbeConsole.ts'],
		outfile: 'dist/strdltn-audio-probe.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
		sourcemap: false,
	},
	{
		...shared,
		// Loaded with audioWorklet.addModule() from beside webview.js. A worklet scope has no modules to import.
		entryPoints: ['src/webview/vibe/worklet.ts'],
		outfile: 'dist/vibe-worklet.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// Emulates real FM-1 hardware firmwares (.fwsc) via fm1-emu's WebAssembly runtime.
		entryPoints: ['src/webview/fm1/worklet.ts'],
		outfile: 'dist/fm1-worklet.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		entryPoints: ['src/webview/recorderWorklet.ts'],
		outfile: 'dist/recorder-worklet.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// Runs a CLAP plugin of the master (src/webview/plugins/songPlugins.ts).
		entryPoints: ['src/webview/plugins/worklet.ts'],
		outfile: 'dist/clap-worklet.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The thread that reads what a plugin's file holds before it is installed (src/extension/plugins/library.ts).
		entryPoints: ['src/desktop/inspect-worker.ts'],
		outfile: 'dist/plugin-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
	},
	{
		...shared,
		// The page around a master plugin's own page, in an editor tab or a browser. Its CSS lands in dist/plugin-page.css.
		entryPoints: ['src/pluginPage/main.ts'],
		outfile: 'dist/plugin-page.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
];

if (process.argv.includes('--test')) {
	builds.push({
		...shared,
		entryPoints: ['src/test/m0.ts'],
		outfile: 'dist/test/m0.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		external: ['vscode'],
	});
}

await writeFunctions('dist');
writeContent('dist');
cpSync('content/strdltn.code-profile', 'dist/strdltn.code-profile');
await copyNative();
// Existing screenshots packaged into dist/welcome/ for the First-Install Welcome Screen.
mkdirSync('dist/welcome', { recursive: true });
for (const [src, dest] of [
	['doc/manual/editor.png', 'dist/welcome/play.png'],
	['doc/screenshot-browser.png', 'dist/welcome/find.png'],
	['doc/screenshot-music.png', 'dist/welcome/mix.png'],
	['doc/screenshot-devices.png', 'dist/welcome/devices.png'],
	['doc/screenshot-hydra.png', 'dist/welcome/midi.png'],
	['doc/screenshot-stage.png', 'dist/welcome/render.png'],
	// Who took the photos of the drum machines, which the Rack and the Browser show.
	['src/ui/machines/CREDITS.txt', 'dist/MACHINE-PHOTOS.txt'],
]) {
	cpSync(src, dest);
}

const contexts = await Promise.all(builds.map((options) => context(options)));
if (watch) {
	await Promise.all(contexts.map((c) => c.watch()));
} else {
	await Promise.all(contexts.map((c) => c.rebuild()));
	await Promise.all(contexts.map((c) => c.dispose()));
}
