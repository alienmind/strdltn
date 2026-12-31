// The native binaries the .vsix ships, built by GitHub Actions in our forks: node-midi (with RtMidi) for
// hardware MIDI, and the priority helper that raises the threads of a playing song on Windows. native.json at the repo
// root names each release and the sha256 of each archive and of the `.node` inside it; scripts/native.mjs fetches the
// archives, checks both sums and copies the binaries to dist/native/. The extension loads them from there
// (src/desktop/nativeBinaries.ts). Pure, so the names, the plan and the checks are tested without a download.
import { sha256Hex } from './sha256.ts';

/** The folder under dist/ that holds the binaries. */
export const NATIVE_DIR = 'native';

/** The binary's file name inside each archive: Node-API 7, the one version both projects build. */
export const NAPI_BINARY = 'node-napi-v7.node';

/** The names of the binaries, as their release assets start. */
export const MIDI = 'midi';
export const PRIORITY_HELPER = 'priority-helper';
/** node-usb, for the screen of a Push. */
export const USB = 'usb';

/** The environment variable that gives a MIDI worker thread the binary's path (src/desktop/midiLoader.ts). */
export const MIDI_BINARY_ENV = 'STRDLTN_MIDI_BINARY';

/** The same for the thread of a Push's screen (src/desktop/display-worker.ts). */
export const USB_BINARY_ENV = 'STRDLTN_USB_BINARY';

/**
 * The binaries of the npm package `usb` by platform, under its `prebuilds/`. They come with the package, whose sum the
 * lockfile holds, so they need no release of ours and no line in native.json.
 */
export const USB_PREBUILDS: Record<string, string> = {
	'win32-x64': 'win32-x64/node.napi.node',
	'win32-arm64': 'win32-arm64/node.napi.node',
	'darwin-x64': 'darwin-x64+arm64/node.napi.node',
	'darwin-arm64': 'darwin-x64+arm64/node.napi.node',
	'linux-x64': 'linux-x64/node.napi.glibc.node',
	'linux-arm64': 'linux-arm64/node.napi.armv8.node',
};

/** The sha256 (hex) of a release archive and of the binary inside it. */
export interface NativeSums {
	archive: string;
	node: string;
}

/** One release of one fork, with the platforms it has a binary for. */
export interface NativeRelease {
	name: string;
	/** `owner/repo` on GitHub. */
	repo: string;
	tag: string;
	/** The workflow that built and attested the release, for `gh attestation verify --signer-workflow`. */
	signer: string;
	/** The headings of THIRD-PARTY-NOTICES.txt that cover this binary. */
	notices: string[];
	/** By `<platform>-<arch>` as Node names them. */
	platforms: Record<string, NativeSums>;
}

export interface NativeManifest {
	binaries: NativeRelease[];
}

/** One binary of one platform: where it comes from and where it goes. */
export interface NativeFile {
	release: NativeRelease;
	key: string;
	sums: NativeSums;
	asset: string;
	url: string;
	/** Its path inside the archive. */
	entry: string;
	/** Its file name under dist/native/. */
	file: string;
}

const SHA256 = /^[0-9a-f]{64}$/;
const KEY = /^(win32|darwin|linux)-(x64|arm64)$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, what: string): string {
	if (typeof value !== 'string' || !value) throw new Error(`native.json: ${what} is not a string`);
	return value;
}

function sums(value: unknown, what: string): NativeSums {
	if (!isRecord(value) || typeof value.archive !== 'string' || typeof value.node !== 'string' || !SHA256.test(value.archive) || !SHA256.test(value.node)) {
		throw new Error(`native.json: ${what} needs "archive" and "node", each a sha256 in lower-case hex`);
	}
	return { archive: value.archive, node: value.node };
}

function release(value: unknown, index: number): NativeRelease {
	if (!isRecord(value)) throw new Error(`native.json: binaries[${index}] is not an object`);
	const name = text(value.name, `binaries[${index}].name`);
	if (!Array.isArray(value.notices) || !value.notices.length) throw new Error(`native.json: ${name} names no notices`);
	if (!isRecord(value.platforms)) throw new Error(`native.json: ${name} has no platforms`);
	const platforms: Record<string, NativeSums> = {};
	for (const [key, entry] of Object.entries(value.platforms)) {
		if (!KEY.test(key)) throw new Error(`native.json: ${name} has an unknown platform ${key}`);
		platforms[key] = sums(entry, `${name} ${key}`);
	}
	return {
		name,
		repo: text(value.repo, `${name}.repo`),
		tag: text(value.tag, `${name}.tag`),
		signer: text(value.signer, `${name}.signer`),
		notices: value.notices.map((notice, i) => text(notice, `${name}.notices[${i}]`)),
		platforms,
	};
}

/** native.json, checked. Throws with the first thing that is wrong. */
export function parseNativeManifest(data: unknown): NativeManifest {
	if (!isRecord(data) || !Array.isArray(data.binaries)) throw new Error('native.json: no "binaries" list');
	return { binaries: data.binaries.map(release) };
}

/**
 * The key of a Node `(platform, arch)`. musl Linux gets its own key, which no release has: the glibc build does not
 * load there.
 */
export function nativeKey(platform: string, arch: string, musl = false): string {
	return `${platform}-${arch}${musl ? '-musl' : ''}`;
}

/** The file name of a binary under dist/native/. */
export function bundledNativeFile(name: string, key: string): string {
	return `${name}-${key}.node`;
}

/** Every binary the build fetches, in the order of native.json. */
export function nativePlan(manifest: NativeManifest): NativeFile[] {
	return manifest.binaries.flatMap((r) =>
		Object.entries(r.platforms).map(([key, s]) => {
			const asset = `${r.name}-${key}.tar.gz`;
			return {
				release: r,
				key,
				sums: s,
				asset,
				url: `https://github.com/${r.repo}/releases/download/${r.tag}/${asset}`,
				entry: `prebuilds/${r.name}-${key}/${NAPI_BINARY}`,
				file: bundledNativeFile(r.name, key),
			};
		}),
	);
}

export function sha256(bytes: Uint8Array): string {
	return sha256Hex(bytes);
}

/** Throws when `bytes` do not have the sum `expected`. */
export function checkSha256(bytes: Uint8Array, expected: string, what: string): void {
	const got = sha256(bytes);
	if (got !== expected) throw new Error(`${what}: sha256 is ${got}, native.json says ${expected}`);
}

/** The notices a binary needs that THIRD-PARTY-NOTICES.txt has no heading for. A heading is a line of its own. */
export function missingNotices(manifest: NativeManifest, notices: string): string[] {
	const headings = new Set(notices.split(/\r?\n/).map((line) => line.trim()));
	return [...new Set(manifest.binaries.flatMap((r) => r.notices))].filter((name) => !headings.has(name));
}
