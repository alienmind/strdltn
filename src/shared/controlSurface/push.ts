// Ableton Push 2 and Push 3 in User mode, from Ableton's "Push 2 MIDI and Display Interface Manual". User mode gives the
// pads, buttons and encoders to the User port, which any program may open, and leaves the Live port to Live. The manual is
// for Push 2; that Push 3 answers to the same numbers is expected, and `pnpm surface:probe` shows it on the device.
import { cc, type HoldKey, type LightColor, type LightTarget, type MoveDirection, noteOn, type PlainButton, type SurfaceAction, type SurfaceProfile } from './model.ts';
import { type PaletteEntry, paletteIndex } from './palette.ts';
import type { SurfaceView } from './viewFront.ts';

const SIZE = 8;
/** The bottom left pad; notes go up to the right, then up. */
const FIRST_PAD = 36;
/** The scene button beside the top row of pads; the numbers go down with the rows. */
const TOP_SCENE = 43;
/** The buttons under the display, above the pads. */
const FIRST_LOWER_BUTTON = 20;
/** The buttons over the display. */
const FIRST_UPPER_BUTTON = 102;
const FIRST_ENCODER = 71;
const HOLDS: Record<HoldKey, number> = { mute: 60, solo: 61, delete: 118, stop: 29, select: 48, duplicate: 88, quantize: 116 };
/** These have a light of the color table, the other holds a white one. */
const COLORED_HOLDS: ReadonlySet<HoldKey> = new Set<HoldKey>(['mute', 'solo', 'stop']);
const SHIFT = 49;
const PLAY = 85;
const ARROWS: Record<MoveDirection, number> = { left: 44, right: 45, up: 46, down: 47 };
const PAGE_LEFT = 62;
const PAGE_RIGHT = 63;
/** Octave up and down: a whole grid at once. */
const OCTAVE_UP = 55;
const OCTAVE_DOWN = 54;
/** The buttons Device and Mix. */
const VIEWS: Record<SurfaceView, number> = { devices: 110, faders: 112 };
/**
 * The buttons of Push 3 that Ableton's manual for Push 2 does not have; the numbers are those of DrivenByMoss, expected and
 * not seen on the device. Push 2 has two buttons for the one with the plus.
 */
const BUTTONS: Record<PlainButton, number> = { add: 32, swap: 33, sets: 80, save: 82, undo: 119, notes: 50, session: 51, record: 86, layout: 31, scale: 58, length: 90, new: 87, capture: 65, double: 117, accent: 57, setup: 30, tempo: 3, lock: 83, repeat: 56 };
const ADD_ON_PUSH_2 = [52, 53];
const JOG = { turn: 70, press: 94, left: 93, right: 95, middle: 91 };
const STEPS: Record<MoveDirection, { columns: number; rows: number }> = {
	left: { columns: -1, rows: 0 },
	right: { columns: 1, rows: 0 },
	up: { columns: 0, rows: -1 },
	down: { columns: 0, rows: 1 },
};
/** Messages of a whole turn of an encoder. */
const TURN = 210;

/** Entries of the pads' table by hue. A table loaded into the device by another program can hold other colors. */
export const PUSH_PALETTE: PaletteEntry[] = [
	{ hex: '#ff4032', full: 1, dim: 65 },
	{ hex: '#c93c00', full: 3, dim: 69 },
	{ hex: '#ffc516', full: 8, dim: 79 },
	{ hex: '#fadc3b', full: 7, dim: 77 },
	{ hex: '#b6ff0e', full: 9, dim: 81 },
	{ hex: '#79ff18', full: 10, dim: 83 },
	{ hex: '#34c216', full: 11, dim: 85 },
	{ hex: '#269e72', full: 15, dim: 93 },
	{ hex: '#31adff', full: 16, dim: 95 },
	{ hex: '#3663fc', full: 17, dim: 97 },
	{ hex: '#5722ff', full: 22, dim: 107 },
	{ hex: '#972bff', full: 23, dim: 109 },
	{ hex: '#ff2bd4', full: 26, dim: 115 },
	{ hex: '#ff1032', full: 25, dim: 113 },
];
const WHITE = { full: 122, dim: 123 };
const FULL_VELOCITY = 127;

const midiMode = (mode: number) => [0xf0, 0x00, 0x21, 0x1d, 0x01, 0x01, 0x0a, mode, 0xf7];
const nameOf = <Name extends string>(map: Record<Name, number>, controller: number) => (Object.keys(map) as Name[]).find((name) => map[name] === controller);

function readControl(controller: number, value: number): SurfaceAction | undefined {
	const encoder = controller - FIRST_ENCODER;
	// 1 to 63 to the right, 127 down to 64 to the left.
	if (encoder >= 0 && encoder < SIZE) return { type: 'encoder', index: encoder, turn: (value < 64 ? value : value - 128) / TURN };
	if (controller === SHIFT) return { type: 'shift', on: value > 0 };
	if (controller === JOG.turn) return { type: 'jog', by: value < 64 ? value : value - 128 };
	const held = nameOf(HOLDS, controller);
	if (held) return { type: 'hold', key: held, on: value > 0 };
	if (controller === BUTTONS.accent) return { type: 'accent', on: value > 0 };
	if (controller === BUTTONS.repeat) return { type: 'repeat', on: value > 0 };
	if (!value) return controller === BUTTONS.notes || controller === BUTTONS.session ? { type: 'pads', mode: controller === BUTTONS.notes ? 'notes' : 'session', off: true } : undefined;
	const row = TOP_SCENE - controller;
	if (row >= 0 && row < SIZE) return { type: 'scene', row };
	const lower = controller - FIRST_LOWER_BUTTON;
	if (lower >= 0 && lower < SIZE) return { type: 'lower', index: lower };
	const device = controller - FIRST_UPPER_BUTTON;
	if (device >= 0 && device < SIZE) return { type: 'device', index: device };
	const arrow = nameOf(ARROWS, controller);
	if (arrow) return { type: 'move', ...STEPS[arrow] };
	const view = nameOf(VIEWS, controller);
	if (view) return { type: 'view', view };
	return readPlain(controller);
}

function readPlain(controller: number): SurfaceAction | undefined {
	if (controller === BUTTONS.add || ADD_ON_PUSH_2.includes(controller)) return { type: 'menu', which: 'add' };
	switch (controller) {
		case PAGE_LEFT:
			return { type: 'page', by: -1 };
		case PAGE_RIGHT:
			return { type: 'page', by: 1 };
		case OCTAVE_UP:
			return { type: 'move', ...STEPS.up, whole: true };
		case OCTAVE_DOWN:
			return { type: 'move', ...STEPS.down, whole: true };
		case BUTTONS.swap:
			return { type: 'menu', which: 'swap' };
		case BUTTONS.sets:
			return { type: 'menu', which: 'sets' };
		case BUTTONS.save:
			return { type: 'save' };
		case BUTTONS.notes:
			return { type: 'pads', mode: 'notes' };
		case BUTTONS.session:
			return { type: 'pads', mode: 'session' };
		case BUTTONS.record:
			return { type: 'record' };
		case BUTTONS.scale:
			return { type: 'menu', which: 'scale' };
		case BUTTONS.length:
			return { type: 'menu', which: 'length' };
		case BUTTONS.new:
			return { type: 'clip', what: 'new' };
		case BUTTONS.double:
			return { type: 'clip', what: 'double' };
		case BUTTONS.capture:
			return { type: 'clip', what: 'capture' };
		case BUTTONS.layout:
			return { type: 'layout' };
		case BUTTONS.lock:
			return { type: 'lock' };
		case BUTTONS.setup:
			return { type: 'setup' };
		case BUTTONS.tempo:
			return { type: 'tap' };
		case BUTTONS.undo:
			return { type: 'undo' };
		case JOG.press:
		case JOG.right:
		case JOG.middle:
			return { type: 'enter' };
		case JOG.left:
			return { type: 'back' };
		case PLAY:
			return { type: 'transport', action: 'toggle' };
	}
	return undefined;
}

function read(bytes: readonly number[]): SurfaceAction | undefined {
	const [status = 0, data = 0, value = 0] = bytes;
	const note = (status & 0xf0) === 0x90;
	// Notes 0 to 12 are fingers: on the 8 encoders, then on the others and the strip, which have no use here.
	if ((note || (status & 0xf0) === 0x80) && data < SIZE) return { type: 'touch', index: data, on: note && value > 0 };
	if (note || (status & 0xf0) === 0x80) {
		// A Push 3 set to MPE gives each pad a channel of its own.
		const pad = data - FIRST_PAD;
		if (pad < 0 || pad >= SIZE * SIZE) return undefined;
		const place = { column: pad % SIZE, row: SIZE - 1 - Math.floor(pad / SIZE) };
		return note && value ? { type: 'pad', ...place, velocity: value / FULL_VELOCITY } : { type: 'release', ...place };
	}
	return (status & 0xf0) === 0xb0 && (status & 15) === 0 ? readControl(data, value) : undefined;
}

function light(target: LightTarget, color: LightColor): number[][] {
	const index = paletteIndex(color, PUSH_PALETTE, WHITE);
	const white = color ? (color.dim ? 16 : 127) : 0;
	switch (target.kind) {
		case 'pad':
			return [noteOn(0, FIRST_PAD + (SIZE - 1 - target.row) * SIZE + target.column, index)];
		case 'scene':
			return [cc(0, TOP_SCENE - target.row, index)];
		case 'stopColumn':
			return [cc(0, FIRST_LOWER_BUTTON + target.column, index)];
		case 'move':
			return [cc(0, ARROWS[target.direction], white)];
		case 'device':
			return [cc(0, FIRST_UPPER_BUTTON + target.index, index)];
		case 'lower':
			return [cc(0, FIRST_LOWER_BUTTON + target.index, index)];
		case 'hold':
			return [cc(0, HOLDS[target.key], COLORED_HOLDS.has(target.key) ? index : white)];
		case 'page':
			return [cc(0, target.by < 0 ? PAGE_LEFT : PAGE_RIGHT, white)];
		case 'view':
			return [cc(0, VIEWS[target.view], white)];
		case 'button':
			if (target.name === 'record') return [cc(0, BUTTONS.record, index)];
			return (target.name === 'add' ? [BUTTONS.add, ...ADD_ON_PUSH_2] : [BUTTONS[target.name]]).map((button) => cc(0, button, white));
		case 'play':
			return [cc(0, PLAY, index)];
	}
}

/** The Push named `name`: the same numbers for Push 2 and Push 3. */
export function push(name: string): SurfaceProfile {
	return { name, columns: SIZE, rows: SIZE, levels: 'encoders', enter: [midiMode(1)], leave: [midiMode(0)], read, light };
}
