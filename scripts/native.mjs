// Puts the native binaries of native.json into dist/native/: each release archive is downloaded once into
// .strdltn/tmp/native/ (a filled cache builds offline), checked against its sha256 in native.json, and the `.node`
// inside it is checked again before it is copied. The binaries of node-usb come with its npm package. A sum that does not match fails the build. With --attest (CI) it
// also runs `gh attestation verify` on every archive, which needs `gh` and GH_TOKEN.
//
// `node scripts/native.mjs [--attest]` alone, or `copyNative()` from scripts/build.mjs.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { bundledNativeFile, checkSha256, missingNotices, NATIVE_DIR, nativePlan, parseNativeManifest, sha256, USB, USB_PREBUILDS } from '../src/shared/nativeBinaries.ts';
import { readTar } from '../src/shared/tar.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, '.strdltn', 'tmp', 'native');

function manifest() {
	const parsed = parseNativeManifest(JSON.parse(readFileSync(join(root, 'native.json'), 'utf8')));
	const missing = missingNotices(parsed, readFileSync(join(root, 'THIRD-PARTY-NOTICES.txt'), 'utf8'));
	if (missing.length) throw new Error(`THIRD-PARTY-NOTICES.txt has no heading for ${missing.join(', ')}`);
	return parsed;
}

/** GitHub answers a release download with a 5xx now and then: it is asked again after 2, 4 and 8 seconds. */
async function download(url) {
	for (let wait = 2000; ; wait *= 2) {
		const response = await fetch(url);
		if (response.ok) return new Uint8Array(await response.arrayBuffer());
		if (response.status < 500 || wait > 8000) throw new Error(`native: ${url}: HTTP ${response.status}`);
		console.log(`native: ${url}: HTTP ${response.status}, trying again`);
		await new Promise((done) => setTimeout(done, wait));
	}
}

/** The archive from the cache when its sum matches, else from GitHub. */
async function archive(file) {
	const cached = join(cacheDir, file.release.repo.replace('/', '-'), file.release.tag, file.asset);
	if (existsSync(cached)) {
		const bytes = readFileSync(cached);
		if (sha256(bytes) === file.sums.archive) return { bytes, path: cached };
		console.log(`native: ${cached} does not match native.json, downloading it again`);
	}
	const bytes = await download(file.url);
	checkSha256(bytes, file.sums.archive, file.asset);
	mkdirSync(dirname(cached), { recursive: true });
	writeFileSync(cached, bytes);
	console.log(`native: downloaded ${file.url}`);
	return { bytes, path: cached };
}

function attest(file, path) {
	execFileSync('gh', ['attestation', 'verify', path, '--repo', file.release.repo, '--signer-workflow', `${file.release.repo}/${file.release.signer}`], { stdio: 'inherit' });
	console.log(`native: attestation of ${file.asset} verified`);
}

/** Fills `<dist>/native/` with every binary of native.json, checked. */
export async function copyNative(dist = join(root, 'dist'), options = { attest: false }) {
	const out = join(dist, NATIVE_DIR);
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out, { recursive: true });
	const plan = nativePlan(manifest());
	for (const file of plan) {
		const { bytes, path } = await archive(file);
		if (options.attest) attest(file, path);
		const binary = readTar(gunzipSync(bytes)).get(file.entry);
		if (!binary?.length) throw new Error(`native: ${file.entry} is not in ${file.asset}`);
		checkSha256(binary, file.sums.node, `${file.asset}: ${file.entry}`);
		writeFileSync(join(out, file.file), binary);
	}
	const usb = Object.entries(USB_PREBUILDS);
	for (const [key, path] of usb) copyFileSync(join(root, 'node_modules', 'usb', 'prebuilds', path), join(out, bundledNativeFile(USB, key)));
	console.log(`native: ${plan.length + usb.length} binaries in ${out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await copyNative(undefined, { attest: process.argv.includes('--attest') });
