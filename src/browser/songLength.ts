// The Bars field of Music Controls: the song's length in bars, as parseArrangement reads it. A new number writes the
// song (src/shared/songLength.ts). The spin arrows and the arrow keys only change the field: Enter or leaving the field
// writes, Escape goes back to the song's length.
import { type ControlsState, type FromControls, MAX_SONG_LENGTH } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';

/** Builds the field once and returns how to show a new state. */
export function createLengthControl(into: HTMLElement, post: (message: FromControls) => void): (state: ControlsState) => void {
	const box = into.appendChild(el('label', 'song-length'));
	box.appendChild(el('span', 'song-length-label', 'Bars'));
	const input = box.appendChild(el('input'));
	input.type = 'number';
	input.min = '1';
	input.max = String(MAX_SONG_LENGTH);
	input.step = '1';
	let state: ControlsState = { known: false, playing: false };
	let reverting = false;
	const show = () => {
		if (document.activeElement !== input) input.value = state.lengthCycles ? String(state.lengthCycles) : '';
	};
	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') input.blur();
		if (event.key !== 'Escape') return;
		reverting = true;
		input.blur();
	});
	input.addEventListener('blur', () => {
		const bars = Number(input.value);
		const write = !reverting && Number.isInteger(bars) && bars >= 1 && bars <= MAX_SONG_LENGTH && bars !== state.lengthCycles;
		reverting = false;
		// The field keeps the typed number until the song, written, comes back with it.
		if (write) post({ type: 'length', bars });
		else show();
	});
	return (next) => {
		state = next;
		input.disabled = !next.known || !!next.lengthFixed;
		box.classList.toggle('fixed', !!next.lengthFixed);
		box.title = next.lengthFixed
			? next.lengthFixed
			: next.lengthCycles
				? `The song is ${next.lengthCycles} bars long. Type or step a number, Enter writes it into the song (the clips and curves, or // @length). Escape: back`
				: 'The song has no length yet: a number writes // @length <bars> at the top of the song';
		input.placeholder = next.lengthCycles ? '' : '-';
		show();
	};
}
