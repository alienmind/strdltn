// The front of a Push 3 as data: where each control is, in units of half a millimetre or so on a plate of 1020 x 850, and the
// controller it sends. Measured from the drawing in Ableton's manual; the picture made from it is our own.
import { PUSH_PALETTE } from './push.ts';
import { STEP_RATES } from './stepPages.ts';

export const PLATE = { width: 1020, height: 850 };
export const SCREEN = { x: 196, y: 164, width: 622, height: 103.7 };
export const STRIP = { x: 118, y: 354, width: 54, height: 462 };
export const PADS = { x: 200, y: 354, pitchX: 78, pitchY: 58.6, width: 70, height: 52 };

export type FaceIcon = 'add' | 'swap' | 'device' | 'mix' | 'clip' | 'session' | 'note' | 'play' | 'record' | 'capture' | 'metronome' | 'stop' | 'lock' | 'sets' | 'setup' | 'learn' | 'user' | 'up' | 'down' | 'left' | 'right' | 'scene' | 'middle' | 'line';

export interface FaceButton {
	controller: number;
	name: string;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Shown in place of the name. */
	icon?: FaceIcon;
	/** A small word beside the icon. */
	print?: string;
	/** The name is not written on the button: it is over or under the display, or has an icon. */
	bare?: boolean;
}

export interface FaceKnob {
	name: string;
	x: number;
	y: number;
	radius: number;
	/** What a turn sends. Undefined: it is there and does nothing. */
	controller?: number;
	/** The note of a finger on it. */
	touch?: number;
	/** The button under its press. */
	press?: number;
}

/** `cells` side by side in a box of the plate. */
function row(x: number, y: number, width: number, height: number, cells: [controller: number, name: string, icon?: FaceIcon][]): FaceButton[] {
	const each = width / cells.length;
	return cells.map(([controller, name, icon], i) => ({ controller, name, x: x + i * each, y, width: each, height, ...(icon ? { icon } : {}) }));
}

const column = (x: number, y: number, width: number, height: number, cells: [controller: number, name: string, icon?: FaceIcon][]): FaceButton[] =>
	cells.map(([controller, name, icon], i) => ({ controller, name, x, y: y + (i * height) / cells.length, width, height: height / cells.length, ...(icon ? { icon } : {}) }));

/** The length of a step as it is printed beside the pads: `1/16`, or `1/16t` for its triplet. */
const stepName = (rate: number): string => (rate % 3 ? `1/${rate}` : `1/${(rate * 2) / 3}t`);

const eight = Array.from({ length: 8 }, (_, i) => i);

export const BUTTONS: FaceButton[] = [
	...row(20, 98, 152, 34, [[80, 'Sets', 'sets'], [30, 'Setup', 'setup'], [81, 'Learn', 'learn'], [59, 'User', 'user']]),
	...row(138, 162, 34, 34, [[119, 'Undo']]),
	...row(138, 238, 34, 34, [[82, 'Save']]),
	...row(20, 302, 152, 32, [[83, 'Lock', 'lock'], [29, 'Stop Clip', 'stop'], [60, 'M'], [61, 'S']]),
	...eight.map((i): FaceButton => ({ controller: 102 + i, name: `Upper ${i + 1}`, x: 200 + i * 78, y: 98, width: 70, height: 34, icon: 'line' })),
	...eight.map((i): FaceButton => ({ controller: 20 + i, name: `Lower ${i + 1}`, x: 200 + i * 78, y: 302, width: 70, height: 32, icon: 'line' })),
	...row(844, 98, 152, 34, [[110, 'Device', 'device'], [112, 'Mix', 'mix'], [113, 'Clip', 'clip'], [34, 'Session view', 'session']]),
	...row(844, 162, 32, 34, [[32, 'Add', 'add']]),
	...row(844, 238, 32, 34, [[33, 'Swap', 'swap']]),
	...row(844, 302, 32, 32, [[28, 'Main track', 'line']]),
	...eight.map((i): FaceButton => ({ controller: 43 - i, name: `Scene ${i + 1}`, x: 844, y: PADS.y + i * PADS.pitchY, width: 32, height: PADS.height, icon: 'scene', print: stepName(STEP_RATES[i] ?? 0) })),
	{ controller: 46, name: 'Up', x: 930, y: 304, width: 36, height: 34, icon: 'up' },
	{ controller: 44, name: 'Left', x: 896, y: 336, width: 36, height: 36, icon: 'left' },
	{ controller: 91, name: 'Select', x: 932, y: 338, width: 32, height: 32, icon: 'middle' },
	{ controller: 45, name: 'Right', x: 964, y: 336, width: 36, height: 36, icon: 'right' },
	{ controller: 47, name: 'Down', x: 930, y: 370, width: 36, height: 34, icon: 'down' },
	...row(896, 414, 104, 43, [[50, 'Note', 'note'], [51, 'Session', 'session']]),
	...row(896, 457, 104, 43, [[58, 'Scale'], [31, 'Layout']]),
	...row(896, 532, 104, 50, [[56, 'Repeat'], [57, 'Accent']]),
	...row(896, 590, 104, 39, [[117, 'Double Loop'], [88, 'Duplicate']]),
	...row(896, 629, 104, 39, [[35, 'Convert'], [118, 'Delete']]),
	{ controller: 55, name: 'Octave up', x: 926, y: 680, width: 44, height: 32, icon: 'up', print: 'Octave' },
	{ controller: 62, name: 'Page left', x: 896, y: 712, width: 44, height: 36, icon: 'left', print: 'Page' },
	{ controller: 63, name: 'Page right', x: 956, y: 712, width: 44, height: 36, icon: 'right', print: 'Page' },
	{ controller: 54, name: 'Octave down', x: 926, y: 748, width: 44, height: 32, icon: 'down', print: 'Octave' },
	...row(896, 790, 104, 26, [[49, 'Shift'], [48, 'Select']]),
	...column(20, 414, 74, 110, [[3, 'Tap Tempo'], [9, 'Metronome', 'metronome'], [116, 'Quantize']]),
	...column(20, 556, 74, 60, [[90, 'Fixed Length'], [89, 'Automate']]),
	...column(20, 648, 74, 110, [[87, 'New'], [65, 'Capture', 'capture'], [86, 'Record', 'record']]),
	...column(20, 766, 74, 50, [[85, 'Play', 'play']]),
];

/** The boxes that hold several buttons in one piece of rubber. */
export const PLATES: { x: number; y: number; width: number; height: number }[] = [
	{ x: 20, y: 98, width: 152, height: 34 },
	{ x: 20, y: 302, width: 152, height: 32 },
	{ x: 844, y: 98, width: 152, height: 34 },
	{ x: 896, y: 302, width: 104, height: 104 },
	{ x: 896, y: 414, width: 104, height: 86 },
	{ x: 896, y: 532, width: 104, height: 50 },
	{ x: 896, y: 590, width: 104, height: 78 },
	{ x: 896, y: 678, width: 104, height: 104 },
	{ x: 896, y: 790, width: 104, height: 26 },
	{ x: 20, y: 414, width: 74, height: 110 },
	{ x: 20, y: 556, width: 74, height: 60 },
	{ x: 20, y: 648, width: 74, height: 110 },
	{ x: 20, y: 766, width: 74, height: 50 },
];

export const KNOBS: FaceKnob[] = [
	...eight.map((i): FaceKnob => ({ name: `Encoder ${i + 1}`, x: 235 + i * 78, y: 54, radius: 22, controller: 71 + i, touch: i })),
	{ name: 'Volume', x: 58, y: 216, radius: 33 },
	{ name: 'Swing and tempo', x: 57, y: 378, radius: 22 },
	{ name: 'Jog wheel', x: 948, y: 216, radius: 52, controller: 70, press: 94 },
];

/** The buttons whose light has a color of the table; the others are white and have a brightness. */
const COLORED = new Set([29, 60, 61, 85, 86, ...eight.flatMap((i) => [20 + i, 102 + i, 36 + i])]);

/** The color of a light as the device was told it. Undefined: dark. */
export function lightHex(index: number): { hex: string; dim: boolean } | undefined {
	if (!index) return undefined;
	const entry = PUSH_PALETTE.find(({ full, dim }) => full === index || dim === index);
	return { hex: entry?.hex ?? '#ffffff', dim: entry ? entry.dim === index : index !== 122 };
}

export function buttonLight(controller: number, value: number): { hex: string; dim: boolean } | undefined {
	if (COLORED.has(controller)) return lightHex(value);
	return value ? { hex: '#ffffff', dim: value < 64 } : undefined;
}
