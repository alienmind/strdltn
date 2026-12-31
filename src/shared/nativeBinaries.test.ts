import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bundledNativeFile, checkSha256, missingNotices, nativeKey, nativePlan, parseNativeManifest, sha256, USB_PREBUILDS } from './nativeBinaries.ts';

const repoManifest = () => parseNativeManifest(JSON.parse(readFileSync('native.json', 'utf8')));
const SUM = 'a'.repeat(64);

function manifestWith(platforms: Record<string, unknown>, notices: unknown = ['X']): unknown {
	return { binaries: [{ name: 'midi', repo: 'o/r', tag: 't1', signer: '.github/workflows/w.yml', notices, platforms }] };
}

test('the key of a platform, and the file name under dist/native/', () => {
	assert.equal(nativeKey('win32', 'x64'), 'win32-x64');
	assert.equal(nativeKey('linux', 'arm64', true), 'linux-arm64-musl');
	assert.equal(bundledNativeFile('priority-helper', 'win32-arm64'), 'priority-helper-win32-arm64.node');
});

test('node-usb is there for the platforms of the MIDI binary, with its notices', () => {
	const midi = repoManifest().binaries.find((one) => one.name === 'midi');
	assert.deepEqual(Object.keys(USB_PREBUILDS).sort(), Object.keys(midi?.platforms ?? {}).sort());
	const headings = readFileSync('THIRD-PARTY-NOTICES.txt', 'utf8').split(/\r?\n/);
	assert.ok(headings.includes('node-usb') && headings.includes('libusb'));
});

test('native.json of the repo: six MIDI binaries, two helpers, and nothing else', () => {
	const plan = nativePlan(repoManifest());
	assert.deepEqual(plan.map((f) => f.file).sort(), [
		'midi-darwin-arm64.node',
		'midi-darwin-x64.node',
		'midi-linux-arm64.node',
		'midi-linux-x64.node',
		'midi-win32-arm64.node',
		'midi-win32-x64.node',
		'priority-helper-win32-arm64.node',
		'priority-helper-win32-x64.node',
	]);
});

test('the plan names the release asset, its URL and the binary inside the archive', () => {
	const midi = nativePlan(repoManifest()).find((f) => f.file === 'midi-win32-x64.node');
	assert.equal(midi?.asset, 'midi-win32-x64.tar.gz');
	assert.equal(midi?.url, 'https://github.com/alienmind/strdltn-node-midi/releases/download/strdltn-v3.9.0-1/midi-win32-x64.tar.gz');
	assert.equal(midi?.entry, 'prebuilds/midi-win32-x64/node-napi-v7.node');
	assert.equal(midi?.sums.node, 'bd154edb8da8ff2f9c0e07bfe10882202c06a823e98f7231b09cdd36a2efefe7');
	const helper = nativePlan(repoManifest()).find((f) => f.file === 'priority-helper-win32-arm64.node');
	assert.equal(helper?.url, 'https://github.com/alienmind/strdltn-priority-helper/releases/download/v1.0.0/priority-helper-win32-arm64.tar.gz');
	assert.equal(helper?.entry, 'prebuilds/priority-helper-win32-arm64/node-napi-v7.node');
});

test('a manifest with a bad sum, an unknown platform or no notices is refused', () => {
	assert.doesNotThrow(() => parseNativeManifest(manifestWith({ 'linux-x64': { archive: SUM, node: SUM } })));
	assert.throws(() => parseNativeManifest(manifestWith({ 'linux-x64': { archive: 'abc', node: SUM } })), /sha256/);
	assert.throws(() => parseNativeManifest(manifestWith({ 'linux-x64': { archive: SUM.toUpperCase(), node: SUM } })), /sha256/);
	assert.throws(() => parseNativeManifest(manifestWith({ 'win32-ia32': { archive: SUM, node: SUM } })), /unknown platform/);
	assert.throws(() => parseNativeManifest(manifestWith({}, [])), /no notices/);
	assert.throws(() => parseNativeManifest({}), /binaries/);
});

test('the sum check passes the right bytes and names what failed', () => {
	const bytes = new TextEncoder().encode('abc');
	const sum = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
	assert.equal(sha256(bytes), sum);
	assert.doesNotThrow(() => checkSha256(bytes, sum, 'x.tar.gz'));
	assert.throws(() => checkSha256(new TextEncoder().encode('abd'), sum, 'x.tar.gz'), /x\.tar\.gz: sha256 is [0-9a-f]{64}, native\.json says ba78/);
});

test('every notice a binary needs is a heading of THIRD-PARTY-NOTICES.txt', () => {
	assert.deepEqual(missingNotices(repoManifest(), readFileSync('THIRD-PARTY-NOTICES.txt', 'utf8')), []);
	const manifest = parseNativeManifest(manifestWith({ 'linux-x64': { archive: SUM, node: SUM } }, ['RtMidi', 'node-midi']));
	assert.deepEqual(missingNotices(manifest, 'RtMidi\n======\ntext about node-midi\n'), ['node-midi']);
	assert.deepEqual(missingNotices(manifest, 'RtMidi\r\n\r\n  node-midi  \r\n'), []);
});
