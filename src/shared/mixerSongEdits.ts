import { assignMissingColorEdits, colorEdit, duckEdits, type Edits, unduckEdits } from './chains.ts';
import { lfoEdits, lfoRemoveEdits, lfoUpdateEdits } from './lfo.ts';
import { liveEdits } from './midiIn.ts';
import type { FromMixer } from './mixer.ts';

/** A message of the Faders page that is an edit of the song: an LFO, a cable, L, a color. */
export type SongEdit = Extract<FromMixer, { type: 'lfo' | 'lfoEdit' | 'duck' | 'unduck' | 'live' | 'setColor' | 'assignColors' }>;

/** The edits a message of the Faders page makes, on `text`. L: `.midiin` on REC IN's port (`recordInput`), or taken away. */
export function mixerSongEdits(text: string, message: SongEdit, recordInput: string): Edits {
	switch (message.type) {
		case 'lfo':
			return lfoEdits(text, message.slider, message.lfo, message.chain);
		case 'lfoEdit':
			return message.lfo ? lfoUpdateEdits(text, message.index, message.lfo) : lfoRemoveEdits(text, message.index);
		case 'duck':
			return duckEdits(text, message.from, message.to, message.move);
		case 'unduck':
			return unduckEdits(text, message.from, message.orbit);
		case 'live':
			return liveEdits(text, message.chain, recordInput);
		case 'assignColors':
			return { edits: assignMissingColorEdits(text) };
		case 'setColor': {
			const edit = colorEdit(text, message.chain, message.color);
			return { edits: edit ? [edit] : [] };
		}
	}
}
