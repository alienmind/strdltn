// The edits of the song that Music Controls ask for: the BPM box, the scale control, the Bars field and the
// Quantization menu. The host reads the song, calls this and writes the result as one undo step.
import type { Edits } from './chains.ts';
import { tempoEdit } from './tempo.ts';
import type { ControlsState, FromControls } from './controls.ts';
import { quantizeEdits, readQuantize, songQuantize } from './quantize.ts';
import { songLengthEdits } from './songLength.ts';
import { followSongScaleEdits, songScaleEdits, songScaleView } from './songScale.ts';

/** A message of Music Controls that writes the song. */
export type SongControl = Extract<FromControls, { type: 'tempo' | 'songScale' | 'length' | 'quantize' }>;

export function isSongControl(message: FromControls): message is SongControl {
	return message.type === 'tempo' || message.type === 'songScale' || message.type === 'length' || message.type === 'quantize';
}

/** What Music Controls show of the song's own settings that live in its code: the scale and the launch quantization. */
export function songControlsView(code: string): Pick<ControlsState, 'scale' | 'quantize'> {
	return { scale: songScaleView(code), quantize: songQuantize(code) };
}

export function controlEdits(code: string, message: SongControl): Edits {
	if (message.type === 'length') return songLengthEdits(code, message.bars);
	if (message.type === 'quantize') {
		// The page's message is checked: a value that is none of Live's writes nothing.
		const value = readQuantize(message.value);
		return value ? { edits: quantizeEdits(code, value) } : { refused: `${String(message.value)} is not a launch quantization` };
	}
	if (message.type === 'songScale') return message.action === 'set' ? songScaleEdits(code, message.value) : followSongScaleEdits(code, message.only);
	const change = tempoEdit(code, message.bpm);
	return { edits: change ? [change] : [] };
}
