// What makes the web editor an app that can be installed (src/web/app): the manifest, its icons, and the service worker
// with the list of all files of the build. Runs last, when they are all there.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { build } from 'esbuild';

/** Loaded only for a reader: the credits. */
const NOT_KEPT = /^(LICENSE|THIRD-PARTY-NOTICES|MACHINE-PHOTOS)\.txt$/;

export async function writeApp(out, options) {
	for (const name of ['manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable.png']) cpSync(`src/web/app/${name}`, `${out}/${name}`);
	const hash = createHash('sha256');
	const files = readdirSync(out, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => relative(out, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
		.filter((name) => !NOT_KEPT.test(name))
		.sort();
	for (const name of files) hash.update(name).update(readFileSync(`${out}/${name}`));
	const app = { version: hash.digest('hex').slice(0, 16), files: files.filter((name) => name !== 'index.html').map(encodeURI) };
	// The page knows its own version, whichever service worker gave it.
	writeFileSync(`${out}/index.html`, readFileSync(`${out}/index.html`, 'utf8').replace('<head>', `<head>\n<meta name="strdltn-version" content="${app.version}">`));
	await build({ ...options, entryPoints: { 'service-worker': 'src/web/app/worker.ts' }, outdir: out, format: 'iife', define: { __APP__: JSON.stringify(app) } });
}
