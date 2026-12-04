// What a song may call that the engine page does not do (yet), so that such a song still evaluates and plays the
// rest. MIDI out and in stay with the song's webview, which sends them through the extension host: the integrated
// browser refuses WebMIDI, and a second sender would play every MIDI note twice. Firmware devices run only in the
// webview. Names as in src/webview/midi.ts and src/webview/vibe/index.ts.
import * as strudelCore from '@strudel/core';
import { type KnobOptions, knobOptions } from '../shared/midi';
import '../webview/vibe/vp';

/** The name the transpiled song calls for `.midiin('Port')` (KEYS in src/webview/midi.ts). */
export const KEYS = 'strdltnKeys';

export function pageScope(warnOnce: (message: string) => void): Record<string, unknown> {
	// `.midi()` sends nothing here: the song's webview sends the notes.
	(strudelCore.Pattern.prototype as Record<string, unknown>).midi = function (this: unknown) {
		return this;
	};
	return {
		// A knob is its start value until stage 2 brings the CC values here.
		midin: async () => (_cc: number, second?: number | KnobOptions) => strudelCore.pure(knobOptions(second).start),
		midikeys: async () => () => strudelCore.silence,
		[KEYS]: async () => strudelCore.silence,
		midimaps: async () => undefined,
		defaultmidimap: () => undefined,
		firmware: () => warnOnce('firmware devices do not play in the engine page yet: their parts are silent here'),
	};
}
