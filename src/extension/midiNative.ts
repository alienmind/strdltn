// MIDI support is node-midi's binary for this machine, shipped in dist/native/ (src/shared/nativeBinaries.ts). The
// workers load it from the path in MIDI_BINARY_ENV (src/extension/midiLoader.ts). Without one, MIDI stays off.
import { home, type Log } from '#host';
import * as vscode from 'vscode';
import { MIDI } from '../shared/nativeBinaries';
import { MidiBridge } from './midi';
import { bundledBinary } from './nativeBinaries';

/** The MIDI bridge with the binary of this machine. */
export function createMidi(context: vscode.ExtensionContext, output: Log): MidiBridge {
	const dist = home.tool.at('dist').disk;
	return new MidiBridge(dist, output, bundledBinary(dist, MIDI, output));
}
