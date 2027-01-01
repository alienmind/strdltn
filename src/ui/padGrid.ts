// The pads of a Drum Rack, in its card (src/devices/components/bank.ts) and in the clip window (src/clip/pads.ts): four to a
// row from the bottom left, as Live lays them out. A pad is played: it sounds when it is pressed, not when it is let go.
// And the button that writes what was tapped last into the pattern.
import type { PadView } from '../shared/padTaps.ts';
import { el, svgEl } from './dom.ts';
import { flash } from './flash.ts';
import './padGrid.css';

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Live's name of a drum note: MIDI 36 is C1. */
function padNote(midi: number): string {
	return `${PITCH_CLASSES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

export interface PadHand {
	tap(sound: string): void;
	/** A right click of the mouse. A finger has none: one that rests on a pad plays it. */
	menu?(pad: PadView, node: HTMLElement): void;
	/** More for the tooltip of a pad. */
	hint?: string;
}

function padButton(pad: PadView | undefined, hand: PadHand): HTMLElement {
	const node = el('button', `pad${pad ? '' : ' empty'}${pad?.used ? ' on' : ''}`);
	if (!pad) {
		node.disabled = true;
		return node;
	}
	const { sound, note } = pad;
	node.dataset.sound = sound;
	node.append(el('span', 'pad-sound', sound), el('span', 'pad-note', note === undefined ? '-' : padNote(note)));
	node.title = `${sound}: tap to play it. ${note === undefined ? 'No MIDI note plays it' : `MIDI note ${note} (${padNote(note)}) plays it when recording and live`}.${hand.hint ? ` ${hand.hint}` : ''}`;
	const play = () => {
		hand.tap(sound);
		flash(node);
	};
	let finger = false;
	node.addEventListener('pointerdown', (event) => {
		finger = event.pointerType !== 'mouse';
		if (event.button === 0) play();
	});
	// Enter on the pad in focus: a press of the keyboard has no pointer.
	node.addEventListener('click', (event) => event.detail === 0 && !finger && play());
	node.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		if (!finger) hand.menu?.(pad, node);
	});
	return node;
}

export function padGrid(pads: readonly PadView[], hand: PadHand): HTMLElement {
	const grid = el('div', 'pads');
	for (let row = 3; row >= 0; row--) for (let column = 0; column < 4; column++) grid.appendChild(padButton(pads[row * 4 + column], hand));
	return grid;
}

/** Red arrow back: it is lit by `.tapped` on a parent while taps wait. */
export function captureButton(capture: () => void): HTMLButtonElement {
	const button = el('button', 'tool capture-button');
	button.title = 'Keep what you played: writes the last bars you played on the pads or the keys into the clip, on the grid. It adds to what is there. Until then nothing is written';
	button.setAttribute('aria-label', 'Keep what you played');
	const icon = button.appendChild(svgEl('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' }));
	icon.appendChild(svgEl('path', { d: 'M14 8H3M7.5 3.5 3 8l4.5 4.5' }));
	button.addEventListener('click', capture);
	return button;
}
