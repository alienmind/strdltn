// Downloads the VSCodium web server (reh-web) for Windows x64, checks it against the
// .sha256 that VSCodium publishes beside it, extracts it into its own directory and
// removes the built-in extensions strdltn does not need. Everything lands under
// .strdltn/tmp/standalone/, which is gitignored, so the binary is never committed.
//
//   node standalone/shell/fetch.mjs            the pinned version
//   node standalone/shell/fetch.mjs --force    extract and trim again
//   node standalone/shell/fetch.mjs --no-trim  keep every built-in extension (to compare)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Pinned so two runs give the same server. VSCodium 1.143.17232 is VS Code 1.143; our
// package.json asks for engines.vscode ^1.95.0.
export const VERSION = '1.143.17232';
const ASSET = `vscodium-reh-web-win32-x64-${VERSION}.tar.gz`;
const BASE = `https://github.com/VSCodium/vscodium/releases/download/${VERSION}/`;

export const root = resolve(import.meta.dirname, '..', '..');
export const work = join(root, '.strdltn', 'tmp', 'standalone');
export const serverDir = join(work, `server-${VERSION}`);

// The workbench starts with no built-in extension at all. We keep JSON and Markdown for
// the files a music folder holds, the media preview for samples, the default themes and
// file icons, and `javascript`: the strudel grammar includes source.js from it.
// Everything else in extensions/ is removed: git, the debuggers, the other languages,
// the extra themes, the sign-in providers, the TypeScript server in node_modules.
const KEEP = new Set([
	'configuration-editing',
	'json',
	'json-language-features',
	'markdown-basics',
	'markdown-language-features',
	'media-preview',
	'javascript',
	'theme-defaults',
	'theme-seti',
]);

export async function download(url, file) {
	const response = await fetch(url, { redirect: 'follow' });
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}

export function sha256(file) {
	return createHash('sha256').update(readFileSync(file)).digest('hex');
}

async function fetchArchive() {
	const downloads = join(work, 'downloads');
	mkdirSync(downloads, { recursive: true });
	const archive = join(downloads, ASSET);
	const sumFile = `${archive}.sha256`;
	if (!existsSync(sumFile)) await download(BASE + ASSET + '.sha256', sumFile);
	const expected = readFileSync(sumFile, 'utf8').trim().split(/\s+/)[0].toLowerCase();
	if (!existsSync(archive) || sha256(archive) !== expected) {
		console.log(`downloading ${BASE}${ASSET}`);
		await download(BASE + ASSET, archive);
	}
	const actual = sha256(archive);
	if (actual !== expected) throw new Error(`checksum mismatch for ${ASSET}: expected ${expected}, got ${actual}`);
	console.log(`sha256 ok ${actual}`);
	return archive;
}

function extract(archive) {
	rmSync(serverDir, { recursive: true, force: true });
	mkdirSync(serverDir, { recursive: true });
	// The tar.exe of Windows (bsdtar). The tar of Git Bash reads C: as a remote host.
	execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xzf', archive, '-C', serverDir], { stdio: 'inherit' });
}

function trim() {
	const extensions = join(serverDir, 'extensions');
	const removed = [];
	for (const name of readdirSync(extensions)) {
		if (KEEP.has(name) || name.endsWith('.json')) continue;
		rmSync(join(extensions, name), { recursive: true, force: true });
		removed.push(name);
	}
	writeFileSync(join(serverDir, 'trimmed.txt'), removed.join('\n') + '\n');
	console.log(`removed ${removed.length} built-in extensions, kept ${readdirSync(extensions).length}`);
}

export async function ensureServer({ force = false, noTrim = false } = {}) {
	const ready = join(serverDir, 'bin', 'codium-server.cmd');
	if (existsSync(ready) && !force) return serverDir;
	extract(await fetchArchive());
	if (!noTrim) trim();
	return serverDir;
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
	const dir = await ensureServer({ force: process.argv.includes('--force'), noTrim: process.argv.includes('--no-trim') });
	console.log(dir);
}
