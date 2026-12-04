// Stands in for @julusian/midi's `load-native.js` in the bundles of the MIDI workers (an esbuild plugin in
// scripts/build.mjs swaps it in). The package's own loader looks for `prebuilds/` beside the bundle; the binary is in
// dist/native/ under another name, so it comes from the path the host puts in the worker's environment
// (src/extension/midiNative.ts). The `require` of a runtime path stays a real Node require in the CommonJS bundle.
import { MIDI_BINARY_ENV } from '../shared/nativeBinaries';

export default function loadNativeBinding(): unknown {
	const file = process.env[MIDI_BINARY_ENV];
	if (!file) throw new Error(`MIDI is not available: this build has no MIDI binary for ${process.platform}-${process.arch}`);
	return require(file);
}
