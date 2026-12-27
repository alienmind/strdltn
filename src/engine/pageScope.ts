// What a song may call in the engine page beyond upstream's scope: MIDI, with the song webview's own module
// (src/webview/midi.ts). The page is a client of the MIDI bridge of the extension host of its own (src/extension/
// pageRelay.ts), because the integrated browser refuses WebMIDI; the silent webview sends no notes. `firmware` comes
// from src/engine/pageAudio.ts.
import { midiScope } from '../webview/midi';
import '../webview/vibe/vp';

export const pageScope: Record<string, unknown> = { ...midiScope };
