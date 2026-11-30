// Where the native binary of @julusian/midi comes from and where it is kept. The extension does not ship it:
// the user downloads it, after a warning, from the npm registry's tarball of the very version that is bundled.

/** The folders of `prebuilds/` in the @julusian/midi tarball, one per platform it has a binary for. */
export const MIDI_PREBUILDS = [
	'darwin-arm64',
	'darwin-x64',
	'linux-arm',
	'linux-arm64',
	'linux-x64',
	'linux-x64-musl',
	'win32-arm64',
	'win32-ia32',
	'win32-x64',
] as const;

/** The binary's file name inside each prebuild folder: N-API 7, the only one the package builds. */
export const MIDI_BINARY = 'node-napi-v7.node';

/** The prebuild folder for a Node `(platform, arch)`, or undefined when the package has none for it. */
export function midiPrebuildKey(platform: string, arch: string, musl: boolean): string | undefined {
	const key = `${platform}-${arch}${musl ? '-musl' : ''}`;
	return (MIDI_PREBUILDS as readonly string[]).includes(key) ? key : undefined;
}

/** The npm registry's tarball of `@julusian/midi` at `version`. */
export function midiTarballUrl(version: string): string {
	return `https://registry.npmjs.org/@julusian/midi/-/midi-${version}.tgz`;
}

/** The path of a prebuild's binary inside the npm tarball. */
export function midiTarEntry(key: string): string {
	return `package/prebuilds/midi-${key}/${MIDI_BINARY}`;
}

/** Where the binary is kept, below the extension's global storage, as path parts. */
export function midiStoreParts(version: string, key: string): string[] {
	return ['native', `midi-${version}`, `midi-${key}`, MIDI_BINARY];
}

/** True when a song's code talks to MIDI hardware: out, in, knobs or a keyboard. */
export function songUsesMidi(code: string): boolean {
	return /\.(midi|midiin|knob)\s*\(|\b(midin|midikeys)\s*\(/.test(code);
}

/** The environment variable that gives a MIDI worker thread the binary's path (src/extension/midiLoader.ts). */
export const MIDI_BINARY_ENV = 'STRDLTN_MIDI_BINARY';
