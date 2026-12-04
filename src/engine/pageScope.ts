// What a song may call in the engine page beyond upstream's scope. MIDI is the song webview's own module
// (src/webview/midi.ts): the page is a client of the MIDI bridge of the extension host of its own (src/extension/
// pageRelay.ts), because the integrated browser refuses WebMIDI; the silent webview sends no notes. Firmware devices run
// only in the webview so far, so such a song still evaluates and plays the rest.
import { midiScope } from '../webview/midi';
import '../webview/vibe/vp';

export function pageScope(warnOnce: (message: string) => void): Record<string, unknown> {
	return {
		...midiScope,
		firmware: () => warnOnce('firmware devices do not play in the engine page yet: their parts are silent here'),
	};
}
