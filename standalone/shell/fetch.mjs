// Downloads the VSCodium web server (reh-web), checks it against the .sha256 that VSCodium publishes beside it,
// extracts it into its own directory and removes the built-in extensions strdltn does not need. Everything lands
// under .strdltn/tmp/standalone/, which is gitignored, so the binary is never committed. The dev launcher takes the
// server of this machine; scripts/standalone-package.mjs takes the one of each target it packages.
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
const BASE = `https://github.com/VSCodium/vscodium/releases/download/${VERSION}/`;
const serverAsset = (target) => `vscodium-reh-web-${target}-${VERSION}.tar.gz`;

export const HOST_TARGET = `${process.platform}-${process.arch}`;
export const root = resolve(import.meta.dirname, '..', '..');
export const work = join(root, '.strdltn', 'tmp', 'standalone');
export const downloads = join(work, 'downloads');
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

/** Downloads `url` into downloads/ as `name` unless a copy with the expected sha256 is there, and checks it. */
export async function fetchChecked(url, expected, name = url.split('/').pop()) {
	mkdirSync(downloads, { recursive: true });
	const file = join(downloads, name);
	if (!existsSync(file) || sha256(file) !== expected) {
		console.log(`downloading ${url}`);
		await download(url, file);
	}
	const actual = sha256(file);
	if (actual !== expected) throw new Error(`checksum mismatch for ${url}: expected ${expected}, got ${actual}`);
	return file;
}

/**
 * Extracts a .zip or .tar.gz with the tools of this OS, keeping file modes and symbolic links where the OS has them.
 * The tar.exe of Windows (bsdtar) reads zip files too; the tar of Git Bash reads C: as a remote host. GNU tar on
 * Linux does not read zip files, and ditto is the macOS tool that keeps an app bundle's links and attributes.
 */
export function unpack(archive, dir) {
	mkdirSync(dir, { recursive: true });
	const zip = archive.endsWith('.zip') || archive.endsWith('.vsix');
	if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', archive, '-C', dir], { stdio: 'inherit' });
	else if (!zip) execFileSync('tar', ['-xzf', archive, '-C', dir], { stdio: 'inherit' });
	else if (process.platform === 'darwin') execFileSync('ditto', ['-x', '-k', archive, dir], { stdio: 'inherit' });
	else execFileSync('unzip', ['-q', '-o', archive, '-d', dir], { stdio: 'inherit' });
}

/** The server archive of `target` (`win32-x64`, `linux-x64`, `darwin-arm64`...), checked against its `.sha256`. */
export async function fetchServerArchive(target = HOST_TARGET) {
	mkdirSync(downloads, { recursive: true });
	const asset = serverAsset(target);
	const sumFile = join(downloads, `${asset}.sha256`);
	if (!existsSync(sumFile)) await download(BASE + asset + '.sha256', sumFile);
	const expected = readFileSync(sumFile, 'utf8').trim().split(/\s+/)[0].toLowerCase();
	const archive = await fetchChecked(BASE + asset, expected);
	console.log(`sha256 ok ${expected}`);
	return archive;
}

/** Removes the built-in extensions outside KEEP from an extracted server and lists them in trimmed.txt. */
export function trimServer(dir) {
	const extensions = join(dir, 'extensions');
	const removed = [];
	for (const name of readdirSync(extensions)) {
		if (KEEP.has(name) || name.endsWith('.json')) continue;
		rmSync(join(extensions, name), { recursive: true, force: true });
		removed.push(name);
	}
	writeFileSync(join(dir, 'trimmed.txt'), removed.join('\n') + '\n');
	console.log(`removed ${removed.length} built-in extensions, kept ${readdirSync(extensions).length}`);
}

/** The server of this machine for the dev launchers, extracted and trimmed once. */
export async function ensureServer({ force = false, noTrim = false } = {}) {
	if (existsSync(join(serverDir, 'out', 'server-main.js')) && !force) return serverDir;
	const archive = await fetchServerArchive();
	rmSync(serverDir, { recursive: true, force: true });
	unpack(archive, serverDir);
	if (!noTrim) trimServer(serverDir);
	return serverDir;
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
	const dir = await ensureServer({ force: process.argv.includes('--force'), noTrim: process.argv.includes('--no-trim') });
	console.log(dir);
}
