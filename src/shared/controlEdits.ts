// The edits of the song that Music Controls ask for: the BPM box, the scale control and the Bars field. The host reads
// the song, calls this and writes the result as one undo step.
import type { Edits } from './chains.ts';
import { tempoEdit } from './tempo.ts';
import type { FromControls } from './controls.ts';
import { songLengthEdits } from './songLength.ts';
import { followSongScaleEdits, songScaleEdits } from './songScale.ts';

/** A message of Music Controls that writes the song. */
export type SongControl = Extract<FromControls, { type: 'tempo' | 'songScale' | 'length' }>;

export function isSongControl(message: FromControls): message is SongControl {
	return message.type === 'tempo' || message.type === 'songScale' || message.type === 'length';
}

export function controlEdits(code: string, message: SongControl): Edits {
	if (message.type === 'length') return songLengthEdits(code, message.bars);
	if (message.type === 'songScale') return message.action === 'set' ? songScaleEdits(code, message.value) : followSongScaleEdits(code);
	const change = tempoEdit(code, message.bpm);
	return { edits: change ? [change] : [] };
}
