// MIDI support is node-midi's binary for this machine, shipped in dist/native/ (src/shared/nativeBinaries.ts). The
// workers load it from the path in MIDI_BINARY_ENV (src/desktop/midiLoader.ts). Without one, MIDI stays off. On the web
// the ports are the browser's own.
import { desktop } from '#desktop';
import { home, type Log } from '#host';
import { MIDI } from '../shared/nativeBinaries';
import { MidiBridge } from './midi';

/** The MIDI bridge with the binary of this machine. */
export const createMidi = (output: Log): MidiBridge => new MidiBridge(output, desktop ? desktop.bundledBinary(home.tool.at('dist').disk, MIDI, output) : 'the browser');
