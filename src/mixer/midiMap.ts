// MIDI map mode in the Faders view (MAP in Music Controls): every fader of a slider is outlined, and a click on one
// learns a knob of the MIDI controller for it instead of moving it. A fader that has a knob gets the new one: only its
// own knob button takes a knob off. Escape ends the mode.
import { post } from './dom.ts';

/** Listens on the strips; returns how to turn the mode on or off. */
export function listenForMidiMap(strips: HTMLElement): (on: boolean) => void {
	let on = false;
	strips.addEventListener(
		'pointerdown',
		(event) => {
			if (!on || event.button !== 0) return;
			const input = (event.target as HTMLElement).closest('.fader')?.querySelector<HTMLInputElement>('input[data-slider]');
			if (!input) return;
			event.preventDefault();
			event.stopPropagation();
			post({ type: 'knob', index: Number(input.dataset.slider) });
		},
		true,
	);
	document.addEventListener('keydown', (event) => {
		if (on && event.key === 'Escape') post({ type: 'mapMode', on: false });
	});
	return (next) => {
		on = next;
		strips.classList.toggle('midi-map', next);
	};
}
