// Novation Launchkey MK3 (49, 61 and 88 keys: with faders; 25 and 37: without) in its DAW mode, from Novation's
// "Launchkey [MK3] Programmer's Reference Guide". The DAW port carries the pads, buttons, pots and faders; the keys, the
// wheels and the drum pads stay on the other port, so the keyboard plays on while the pads launch.
import { cc, type LightColor, type LightTarget, noteOn, type SurfaceAction, type SurfaceProfile } from './model.ts';
import { type PaletteEntry, paletteIndex } from './palette.ts';

/** The first note of each row of pads in Session mode, on channel 1. */
const PAD_ROWS = [96, 112] as const;
/** The pots above the pads: 21 to 28 on channel 16, in every mode of theirs but the custom ones. */
const FIRST_POT = 21;
const POTS = 8;
const FIRST_FADER = 53;
const FADERS = 8;
/** The buttons under the faders. The ninth (45, Arm/Select) belongs to the master fader. */
const FIRST_FADER_BUTTON = 37;
const SCENE_LAUNCH = 104;
const STOP_SOLO_MUTE = 105;
const SCENE_UP = 106;
const SCENE_DOWN = 107;
const TRACK_LEFT = 102;
const TRACK_RIGHT = 103;
const SHIFT = 108;
const PLAY = 115;
const STOP = 116;
/** The pads' mode, reported when the user changes it. */
const PAD_MODE = 3;
const SESSION_MODE = 2;
const CHANNEL_16 = 15;

/** The hues of the device's table at full light: each is followed by a darker one two places on. */
const HUES = ['#f9655f', '#feb35f', '#fffe63', '#c9fa5b', '#63fd60', '#64fa88', '#60fdc9', '#5efde2', '#5eebfe', '#61c7fa', '#615ffb', '#9963fe', '#f965fb', '#fb63b9'];
export const LAUNCHKEY_PALETTE: PaletteEntry[] = HUES.map((hex, i) => ({ hex, full: 5 + 4 * i, dim: 7 + 4 * i }));
const WHITE = { full: 3, dim: 1 };

/** The SysEx headers: the 88 has its own. A device ignores the other one, and the port's name does not say the size. */
const HEADERS = [0x12, 0x0f].map((model) => [0xf0, 0x00, 0x20, 0x29, 0x02, model]);

/** Where the screen's text of the first pot and of the first fader goes. */
const POT_TEXT = 0x38;
const FADER_TEXT = 0x50;
const LINE = 16;
/** Text for the screen: 16 characters of plain ASCII. */
const text = (line: string) => [...line.slice(0, LINE)].map((c) => (c >= ' ' && c <= '~' ? c.charCodeAt(0) : 0x3f));
const sysex = (...bytes: number[]) => HEADERS.map((header) => [...header, ...bytes, 0xf7]);

function readButton(channel: number, controller: number, value: number): SurfaceAction | undefined {
	const down = value > 0;
	if (controller === SHIFT) return { type: 'shift', on: down };
	if (!down) return undefined;
	// Scene Up and Down also come as 104 and 105 on channel 16, for scripts of the Launchkey Mini: only channel 1 is the
	// buttons at the right of the pads.
	if (channel === 0 && controller === SCENE_LAUNCH) return { type: 'scene', row: 0 };
	if (channel === 0 && controller === STOP_SOLO_MUTE) return { type: 'scene', row: 1 };
	if (channel !== CHANNEL_16) return undefined;
	const column = controller - FIRST_FADER_BUTTON;
	if (column >= 0 && column < FADERS) return { type: 'stopColumn', column };
	switch (controller) {
		case FIRST_FADER_BUTTON + FADERS:
			return { type: 'stopAll' };
		case SCENE_UP:
			return { type: 'move', columns: 0, rows: -1 };
		case SCENE_DOWN:
			return { type: 'move', columns: 0, rows: 1 };
		case TRACK_LEFT:
			return { type: 'move', columns: -1, rows: 0 };
		case TRACK_RIGHT:
			return { type: 'move', columns: 1, rows: 0 };
		case PLAY:
			return { type: 'transport', action: 'play' };
		case STOP:
			return { type: 'transport', action: 'stop' };
	}
	return undefined;
}

function read(bytes: readonly number[]): SurfaceAction | undefined {
	const [status = 0, data = 0, value = 0] = bytes;
	const channel = status & 15;
	if ((status & 0xf0) === 0x90 && channel === 0 && value > 0) {
		const row = PAD_ROWS.findIndex((first) => data >= first && data < first + 8);
		return row < 0 ? undefined : { type: 'pad', column: data - PAD_ROWS[row]!, row };
	}
	if ((status & 0xf0) !== 0xb0) return undefined;
	if (channel === CHANNEL_16) {
		if (data === PAD_MODE) return value === SESSION_MODE ? { type: 'shown' } : undefined;
		if (data >= FIRST_POT && data < FIRST_POT + POTS) return { type: 'pot', index: data - FIRST_POT, position: value / 127 };
		if (data >= FIRST_FADER && data < FIRST_FADER + FADERS) return { type: 'fader', index: data - FIRST_FADER, position: value / 127 };
	}
	return readButton(channel, data, value);
}

function forSong([status = 0, data = 0]: readonly number[]): boolean {
	return status === (0xb0 | CHANNEL_16) && data >= FIRST_POT && data < FIRST_POT + POTS;
}

function light(target: LightTarget, color: LightColor): number[][] {
	const index = paletteIndex(color, LAUNCHKEY_PALETTE, WHITE);
	switch (target.kind) {
		case 'pad':
			return [noteOn(0, PAD_ROWS[target.row]! + target.column, index)];
		case 'scene':
			return [cc(0, target.row === 0 ? SCENE_LAUNCH : STOP_SOLO_MUTE, index)];
		case 'lower':
		case 'hold':
		case 'button':
			return [];
		case 'stopColumn':
			// A white light: channel 16 sets its brightness.
			return [cc(CHANNEL_16, FIRST_FADER_BUTTON + target.column, color ? (color.dim ? 16 : 127) : 0)];
		case 'move':
			if (target.direction === 'left' || target.direction === 'right') return [];
			return [cc(0, target.direction === 'up' ? SCENE_UP : SCENE_DOWN, index)];
		// Buttons it has not, or that have no light.
		case 'device':
		case 'page':
		case 'view':
		case 'play':
			return [];
	}
}

export const LAUNCHKEY_MK3: SurfaceProfile = {
	name: 'Launchkey MK3',
	columns: 8,
	rows: 2,
	levels: 'faders',
	// Note 12 on channel 16 is DAW mode, which starts with the pads in Session mode and the faders on Volume.
	enter: [noteOn(CHANNEL_16, 12, 127)],
	leave: [...sysex(0x06), noteOn(CHANNEL_16, 12, 0)],
	read,
	forSong,
	light,
	screen: (lines) => lines.flatMap((line, row) => sysex(0x04, row, ...text(line))),
	levelText: (control, index, name, value) => {
		const at = (control === 'pot' ? POT_TEXT : FADER_TEXT) + index;
		return [...sysex(0x07, at, ...text(name)), ...sysex(0x08, at, ...text(value))];
	},
};
