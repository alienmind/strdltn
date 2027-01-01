// What is printed on the buttons of the virtual Push, drawn around 0, 0 in a box of 16.
import type { FaceIcon } from '../shared/controlSurface/pushFace.ts';

/** Strokes, but for the ones in FILLED. */
export const ICONS: Record<FaceIcon, string> = {
	add: 'M-5 0H5M0-5V5',
	swap: 'M-5.5-1.5A5.5 5.5 0 0 1 4.5-3.5M5.5 1.5A5.5 5.5 0 0 1-4.5 3.5M4.8-6.5V-3.3H1.6M-4.8 6.5V3.3H-1.6',
	device: 'M-3.5 4.5A5.5 5.5 0 1 1 3.5 4.5M0 0L2.5-3.5',
	mix: 'M-5 5V0M0 5V-5M5 5V-2',
	clip: 'M-6-4.5H6V4.5H-6ZM-1.5-2L2 0L-1.5 2Z',
	session: 'M-5-5V5M0-5V5M5-5V5',
	note: 'M-6-4.5H6M-6-1.5H6M-6 1.5H6M-6 4.5H6',
	play: 'M-4-5.5L6 0L-4 5.5Z',
	record: 'M5.5 0A5.5 5.5 0 1 1-5.5 0A5.5 5.5 0 1 1 5.5 0Z',
	capture: 'M-6-2.5V-6H-2.5M2.5-6H6V-2.5M6 2.5V6H2.5M-2.5 6H-6V2.5',
	metronome: 'M-1.5 0A2.5 2.5 0 1 1-6.5 0A2.5 2.5 0 1 1-1.5 0ZM6.5 0A2.5 2.5 0 1 1 1.5 0A2.5 2.5 0 1 1 6.5 0Z',
	stop: 'M-4-4H4V4H-4Z',
	lock: 'M-4.5-.5H4.5V5.5H-4.5ZM-3-.5V-3A3 3 0 0 1 3-3V-.5',
	sets: 'M-4-6H2L4.5-3.5V6H-4Z',
	setup: 'M3 0A3 3 0 1 1-3 0A3 3 0 1 1 3 0ZM0-6V-3.6M0 3.6V6M-6 0H-3.6M3.6 0H6M-4.2-4.2L-2.6-2.6M2.6 2.6L4.2 4.2M-4.2 4.2L-2.6 2.6M2.6-2.6L4.2-4.2',
	learn: 'M-2 3.5C-2 1.5-4.5 .5-4.5-2A4.5 4.5 0 0 1 4.5-2C4.5 .5 2 1.5 2 3.5ZM-1.5 6H1.5',
	user: 'M2.6-3.4A2.6 2.6 0 1 1-2.6-3.4A2.6 2.6 0 1 1 2.6-3.4ZM-5 6C-5-.2 5-.2 5 6',
	up: 'M-5 2.5L0-2.5L5 2.5',
	down: 'M-5-2.5L0 2.5L5-2.5',
	left: 'M2.5-5L-2.5 0L2.5 5',
	right: 'M-2.5-5L2.5 0L-2.5 5',
	scene: 'M-3-4L4 0L-3 4Z',
	middle: 'M-9-9H9V9H-9Z',
	line: 'M-10 6H10',
};
