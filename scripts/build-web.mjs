// Builds the web editor (src/web) as a folder of static files, dist-web/, for any web server. The page needs no
// extension host. `pnpm build` does not run it, and nothing of it goes into the .vsix.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const out = 'dist-web';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/songs`, { recursive: true });
await build({
	entryPoints: { editor: 'src/web/main.ts' },
	outdir: out,
	bundle: true,
	minify: true,
	platform: 'browser',
	// ESM, as the other pages: Hydra comes from a CDN with import().
	format: 'esm',
	target: 'es2022',
	loader: { '.ttf': 'file' },
	assetNames: '[name]',
	logLevel: 'info',
});
cpSync('src/web/index.html', `${out}/index.html`);
cpSync('media/icon.png', `${out}/icon.png`);
cpSync('LICENSE', `${out}/LICENSE.txt`);
cpSync('THIRD-PARTY-NOTICES.txt', `${out}/THIRD-PARTY-NOTICES.txt`);
cpSync('strdltn-template/demo-on-my-way-to-hell.strudel', `${out}/songs/demo.strudel`);
