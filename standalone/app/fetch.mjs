// Downloads Electron for Windows x64 from its GitHub release, checks it against the sha256 pinned here (from the
// release's SHASUMS256.txt), and extracts it under .strdltn/tmp/standalone/. No npm package and no install script:
// the zip is the whole of Electron.
//
//   node standalone/app/fetch.mjs            the pinned version
//   node standalone/app/fetch.mjs --force    extract again
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { download, sha256, work } from '../shell/fetch.mjs';

export const ELECTRON_VERSION = '45.6.1';
const ASSET = `electron-v${ELECTRON_VERSION}-win32-x64.zip`;
const URL = `https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/${ASSET}`;
const SHA256 = 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d';

export const electronDir = join(work, `electron-${ELECTRON_VERSION}`);
export const electronExe = join(electronDir, 'electron.exe');

async function fetchZip() {
	const downloads = join(work, 'downloads');
	mkdirSync(downloads, { recursive: true });
	const zip = join(downloads, ASSET);
	if (!existsSync(zip) || sha256(zip) !== SHA256) {
		console.log(`downloading ${URL}`);
		await download(URL, zip);
	}
	const actual = sha256(zip);
	if (actual !== SHA256) throw new Error(`checksum mismatch for ${ASSET}: expected ${SHA256}, got ${actual}`);
	return zip;
}

export async function ensureElectron({ force = false } = {}) {
	if (existsSync(electronExe) && !force) return electronExe;
	const zip = await fetchZip();
	rmSync(electronDir, { recursive: true, force: true });
	mkdirSync(electronDir, { recursive: true });
	// The tar.exe of Windows (bsdtar) reads zip files too. The tar of Git Bash reads C: as a remote host.
	execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', electronDir], { stdio: 'inherit' });
	return electronExe;
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) console.log(await ensureElectron({ force: process.argv.includes('--force') }));
