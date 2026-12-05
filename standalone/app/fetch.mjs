// Downloads Electron from its GitHub release, checks it against the sha256 pinned here (from the release's
// SHASUMS256.txt), and extracts it under .strdltn/tmp/standalone/. No npm package and no install script: the zip is
// the whole of Electron. The dev launcher takes the Electron of this machine; scripts/standalone-package.mjs takes the
// one of each target it packages.
//
//   node standalone/app/fetch.mjs            the pinned version
//   node standalone/app/fetch.mjs --force    extract again
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fetchChecked, HOST_TARGET, unpack, work } from '../shell/fetch.mjs';

export const ELECTRON_VERSION = '45.6.1';
const SHA256 = {
	'win32-x64': 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d',
	'linux-x64': 'c0970f342bf3d1483195437015f1bb0d319478f6c3d210d538ed21e4222f6a3c',
	'darwin-arm64': 'dc75a922132e76691ab5fbbbd35c57faf0f584752ceb047cdb1cd207b3711eec',
	'darwin-x64': '038b5d278513e9044f99d6848cb6fbe1fdf86665fc6ac620e4f08e8956130352',
};

export const ELECTRON_TARGETS = Object.keys(SHA256);
export const electronDir = join(work, `electron-${ELECTRON_VERSION}`);

/** The executable inside an extracted Electron zip of `platform`. */
export function electronBinary(dir, platform = process.platform) {
	if (platform === 'win32') return join(dir, 'electron.exe');
	if (platform === 'darwin') return join(dir, 'Electron.app', 'Contents', 'MacOS', 'Electron');
	return join(dir, 'electron');
}

/** The Electron zip of `target`, checked against its pinned sha256. */
export function fetchElectronZip(target = HOST_TARGET) {
	const expected = SHA256[target];
	if (!expected) throw new Error(`no pinned Electron for ${target}; pinned: ${ELECTRON_TARGETS.join(', ')}`);
	const asset = `electron-v${ELECTRON_VERSION}-${target}.zip`;
	return fetchChecked(`https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}/${asset}`, expected);
}

/** The Electron of this machine for the dev launchers, extracted once. */
export async function ensureElectron({ force = false } = {}) {
	const binary = electronBinary(electronDir);
	if (existsSync(binary) && !force) return binary;
	const zip = await fetchElectronZip();
	rmSync(electronDir, { recursive: true, force: true });
	unpack(zip, electronDir);
	return binary;
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) console.log(await ensureElectron({ force: process.argv.includes('--force') }));
