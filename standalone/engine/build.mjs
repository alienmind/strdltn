// Builds the engine page: page/main.ts bundled into out/engine.js, and page/index.html beside it. `--watch` rebuilds
// on every change. Uses the repo's esbuild, so the engine page bundles the same upstream packages as the extension.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { context } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'out');
const production = process.argv.includes('--production');

mkdirSync(out, { recursive: true });
copyFileSync(resolve(here, 'page/index.html'), resolve(out, 'index.html'));

const build = await context({
	entryPoints: [resolve(here, 'page/main.ts')],
	outfile: resolve(out, 'engine.js'),
	bundle: true,
	platform: 'browser',
	// ESM so that upstream's `import(src)` (Hydra from a CDN) and `import.meta.url` keep working, as in the webview.
	format: 'esm',
	target: 'es2022',
	sourcemap: !production,
	minify: production,
	logLevel: 'info',
});
if (process.argv.includes('--watch')) {
	await build.watch();
} else {
	await build.rebuild();
	await build.dispose();
}
