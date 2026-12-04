// Builds the bundles: the extension host (Node, CommonJS), its MIDI worker thread, the webview of the editor and the stage, the Browser view, the Mixer view, the Devices view, the Arrangement view (the clip editor is a popup of the editor's webview), the firmware screen popup, and the firmware worklet (browser).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { context } from 'esbuild';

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

// The extension ships no binary of @julusian/midi: the user downloads it from the npm tarball of this exact
// version (src/extension/midiNative.ts), checked against the integrity pnpm-lock.yaml records for it.
const midiVersion = JSON.parse(readFileSync('node_modules/@julusian/midi/package.json', 'utf8')).version;
const lockEntry = readFileSync('pnpm-lock.yaml', 'utf8').split(`'@julusian/midi@${midiVersion}':`)[1] ?? '';
const midiIntegrity = /^\s+resolution: \{integrity: (sha512-[^}\s]+)\}/.exec(lockEntry)?.[1];
if (!midiIntegrity) throw new Error(`no integrity for @julusian/midi@${midiVersion} in pnpm-lock.yaml`);

// The audio helper is Koffi's Windows binary, downloaded the same way (src/extension/audioHelper.ts).
const integrityOf = (name) => /^\s+resolution: \{integrity: (sha512-[^}\s]+)\}/.exec(readFileSync('pnpm-lock.yaml', 'utf8').split(`'${name}':`)[1] ?? '')?.[1];
const audioHelperVersion = JSON.parse(readFileSync('node_modules/@koromix/koffi-win32-x64/package.json', 'utf8')).version;
const audioHelperIntegrity = Object.fromEntries(['win32-x64', 'win32-arm64'].map((key) => [key, integrityOf(`@koromix/koffi-${key}@${audioHelperVersion}`)]));
for (const [key, value] of Object.entries(audioHelperIntegrity)) if (!value) throw new Error(`no integrity for @koromix/koffi-${key}@${audioHelperVersion} in pnpm-lock.yaml`);

/** In the MIDI workers, @julusian/midi loads its binary from the path the host gives (src/extension/midiLoader.ts). */
const midiLoader = {
	name: 'midi-loader',
	setup(build) {
		build.onResolve({ filter: /load-native\.js$/ }, (args) => (/[\\/]@julusian[\\/]midi[\\/]/.test(args.importer) ? { path: resolve('src/extension/midiLoader.ts') } : undefined));
	},
};

const shared = {
	bundle: true,
	sourcemap: !production,
	minify: production,
	logLevel: 'info',
};

const builds = [
	{
		...shared,
		entryPoints: ['src/extension/extension.ts'],
		outfile: 'dist/extension.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		external: ['vscode'],
		define: { __BUILD__: JSON.stringify(stamp), __MIDI_VERSION__: JSON.stringify(midiVersion), __MIDI_INTEGRITY__: JSON.stringify(midiIntegrity), __AUDIO_HELPER_VERSION__: JSON.stringify(audioHelperVersion), __AUDIO_HELPER_INTEGRITY__: JSON.stringify(audioHelperIntegrity) },
	},
	{
		...shared,
		// The thread that owns the MIDI ports (src/extension/midi.ts). @julusian/midi is bundled without its binary.
		entryPoints: ['src/extension/midi-worker.ts'],
		outfile: 'dist/midi-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		plugins: [midiLoader],
	},
	{
		...shared,
		// Worker thread for flashing .fwsc firmware to M-VAVE FM-1 hardware over USB-MIDI SysEx.
		entryPoints: ['src/extension/fm1-flash-worker.ts'],
		outfile: 'dist/fm1-flash-worker.cjs',
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		plugins: [midiLoader],
	},
	{
		...shared,
		// The thread that runs a firmware for the picture of its display (src/extension/previews.ts).
		entryPoints: ['src/extension/preview-worker.ts'],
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
		// The engine page, served by the extension host to VS Code's integrated browser (src/extension/engineServer.ts).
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
		// The Full-Screen Synths Gallery editor tab (UX-10). Its CSS lands in dist/gallery.css.
		entryPoints: ['src/gallery/main.ts'],
		outfile: 'dist/gallery.js',
		platform: 'browser',
		format: 'iife',
		target: 'es2022',
	},
	{
		...shared,
		// The First-Install Welcome Screen editor tab (UX-5). Its CSS lands in dist/welcome.css.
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

await writeFunctions();
// Existing screenshots packaged into dist/welcome/ for the First-Install Welcome Screen (UX-5).
mkdirSync('dist/welcome', { recursive: true });
for (const [src, dest] of [
	['doc/manual/editor.png', 'dist/welcome/play.png'],
	['doc/screenshot-browser.png', 'dist/welcome/find.png'],
	['doc/screenshot-music.png', 'dist/welcome/mix.png'],
	['doc/screenshot-devices.png', 'dist/welcome/devices.png'],
	['doc/screenshot-hydra.png', 'dist/welcome/midi.png'],
	['doc/screenshot-stage.png', 'dist/welcome/render.png'],
]) {
	cpSync(src, dest);
}

/**
 * dist/functions.json: the functions of `@strudel/reference`, for the Functions category of
 * the Browser. Only what a row and its details pane show, with the HTML of the reference
 * turned into text. The full reference is 540 KB; this keeps the extension host light.
 */
async function writeFunctions() {
	const { reference } = await import('@strudel/reference');
	const text = (html = '') =>
		html
			.replace(/<\/p>\s*<p>/g, '\n\n')
			.replace(/<br\s*\/?>/g, '\n')
			.replace(/<[^>]+>/g, '')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/&amp;/g, '&')
			.trim();
	const seen = new Set();
	const functions = [];
	for (const doc of reference.docs) {
		// Inner names (`_fast`) and doubles (a function documented in two files) are left out.
		if (!doc.name || doc.name.startsWith('_') || seen.has(doc.name) || doc.kind === 'package') continue;
		seen.add(doc.name);
		functions.push({
			name: doc.name,
			synonyms: doc.synonyms?.length ? doc.synonyms : undefined,
			description: text(doc.description),
			params: doc.params?.map((p) => ({ name: p.name ?? '', type: (p.type?.names ?? []).join(' | '), description: text(p.description) })),
			example: doc.examples?.[0],
			file: doc.meta?.filename,
		});
	}
	mkdirSync('dist', { recursive: true });
	writeFileSync('dist/functions.json', JSON.stringify(functions));
}

const contexts = await Promise.all(builds.map((options) => context(options)));
if (watch) {
	await Promise.all(contexts.map((c) => c.watch()));
} else {
	await Promise.all(contexts.map((c) => c.rebuild()));
	await Promise.all(contexts.map((c) => c.dispose()));
}
