// The .mid chip of the toolbar: dragged out of the page, it is the picked clip as a MIDI file. The clips themselves are
// drawn on a canvas and dragged with the pointer, so they cannot start a drag of the system. Such a drag must have its
// data when it starts, and the notes come from the engine: the file is asked for when the pointer comes to the chip.
import type { ToArrangement } from '../shared/arrangement.ts';
import { el } from '../ui/dom.ts';
import type { ArrangementState, PaneHost } from './state.ts';

export function midiChip(host: PaneHost): HTMLElement {
	const chip = el('span', 'tool midi-chip', '.mid');
	chip.title = 'Drag the picked clip to a file browser or a DAW as a MIDI file. Right-click the clip to copy it as a file';
	chip.draggable = true;
	const ask = () => {
		const pick = host.state.clipPick;
		if (pick && !host.state.midiFile) host.post({ type: 'clipMidi', op: 'drag', chain: pick.lane, start: pick.start, bars: pick.bars });
	};
	chip.addEventListener('pointerenter', ask);
	chip.addEventListener('dragstart', (event) => {
		const file = host.state.midiFile;
		if (file && event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'copy';
			event.dataTransfer.setData('DownloadURL', `audio/midi:${file.name}:data:audio/midi;base64,${file.data}`);
			return;
		}
		event.preventDefault();
		host.say(host.state.clipPick ? 'The MIDI file is being made: drag again in a moment' : 'Click a clip first, then drag .mid');
	});
	return chip;
}

/** The host made the file: kept when its clip is still the one picked. */
export function takeMidiFile(state: ArrangementState, file: Extract<ToArrangement, { type: 'clipFile' }>): void {
	const pick = state.clipPick;
	if (pick?.lane === file.chain && pick.start === file.start && pick.bars === file.bars) state.midiFile = { name: file.name, data: file.data };
}
