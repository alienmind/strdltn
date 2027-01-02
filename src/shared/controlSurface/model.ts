// What a control surface is to the Session and the Faders, whatever its MIDI looks like: a grid of pads, a launch button
// per row, faders or encoders, and lights. A profile (launchkey.ts, push.ts) turns one device's messages into these
// actions and these lights into its messages, so the rules (ring.ts, sessionPads.ts, levels.ts, controller.ts) know no
// device and run the same over the native MIDI binding and over WebMIDI.

import type { SurfaceView } from './viewFront.ts';

/** A button that changes what another control does while it is held. */
export type HoldKey = 'mute' | 'solo' | 'delete' | 'stop' | 'select' | 'duplicate' | 'new' | 'quantize';

/** The buttons that open a menu: what to add, what to play a part with in place of its sound, which song to play, its scale, and how long a new clip is. */
export type MenuButton = 'add' | 'swap' | 'sets' | 'scale' | 'length';

/** A clip of the part in front: an empty one, the same once more, what was just played written into it, the clip twice as long, or with nothing in it. */
export type ClipButton = 'new' | 'duplicate' | 'capture' | 'double' | 'empty';

/** A button with a light and no other meaning to the rules of the lights. */
export type PlainButton = MenuButton | Exclude<ClipButton, 'new' | 'duplicate' | 'empty'> | 'lock' | 'save' | 'undo' | 'notes' | 'session' | 'record' | 'layout' | 'accent' | 'repeat' | 'setup' | 'tempo';

/** What a hand did. Columns and rows count from the top left pad. */
export type SurfaceAction =
	/** `velocity`: how hard, 0 to 1, from a surface that says so. */
	| { type: 'pad'; column: number; row: number; velocity?: number }
	/** The pad was let go. */
	| { type: 'release'; column: number; row: number }
	/** What the pads are: the notes or drums of the part in front, or the clips. `off`: the button was let go. */
	| { type: 'pads'; mode: 'notes' | 'session'; off?: true }
	/** Keeps Mute or Solo down. */
	| { type: 'lock' }
	/** The pads of Note mode laid out another way, and back. */
	| { type: 'layout' }
	/** Everything at full velocity. */
	| { type: 'accent'; on: boolean }
	/** A pad that is held plays again and again. */
	| { type: 'repeat'; on: boolean }
	/** The settings on the display, and away again. */
	| { type: 'setup' }
	/** One tap of the tempo. */
	| { type: 'tap' }
	| { type: 'clip'; what: ClipButton }
	/** Arms the part in front, or ends its take. */
	| { type: 'record' }
	/** The launch button of a row of pads. */
	| { type: 'scene'; row: number }
	/** The stop button of a column. */
	| { type: 'stopColumn'; column: number }
	/** Stops every part while Shift is held, so a slip of the hand does not end the music. */
	| { type: 'stopAll' }
	/** Moves the ring: by one, by `bank` with Shift held, or by a bank at once (`whole`). */
	| { type: 'move'; columns: number; rows: number; whole?: boolean }
	| { type: 'shift'; on: boolean }
	/** `toggle`: the device has one button for both. */
	| { type: 'transport'; action: 'play' | 'stop' | 'toggle' }
	/** A fader at a position, 0 to 1. */
	| { type: 'fader'; index: number; position: number }
	/** An endless encoder turned, in parts of its whole turn. */
	| { type: 'encoder'; index: number; turn: number }
	/** A pot at a position, 0 to 1. It turns the controls of a device; the levels have their faders. */
	| { type: 'pot'; index: number; position: number }
	/** A button over the names of the devices. */
	| { type: 'device'; index: number }
	/** A button under the display: a part, or a page of the open device. */
	| { type: 'lower'; index: number }
	| { type: 'hold'; key: HoldKey; on: boolean }
	/** A finger on an encoder, or off it. */
	| { type: 'touch'; index: number; on: boolean }
	/** The next or the previous controls of a device; while the levels are in front, the frame by its width. */
	| { type: 'page'; by: 1 | -1 }
	/** Brings a view to the front. */
	| { type: 'view'; view: SurfaceView }
	| { type: 'menu'; which: MenuButton }
	/** The jog wheel: turned by steps, pressed, or pushed to the left. */
	| { type: 'jog'; by: number }
	| { type: 'enter' }
	| { type: 'back' }
	| { type: 'undo'; redo?: boolean }
	| { type: 'save' }
	/** The pads show the Session again (after a drum or a custom mode of the device): the lights have to be sent again. */
	| { type: 'shown' };

export type MoveDirection = 'up' | 'down' | 'left' | 'right';

/** A light of the surface. */
export type LightTarget =
	| { kind: 'pad'; column: number; row: number }
	| { kind: 'scene'; row: number }
	| { kind: 'stopColumn'; column: number }
	| { kind: 'move'; direction: MoveDirection }
	| { kind: 'device'; index: number }
	| { kind: 'lower'; index: number }
	| { kind: 'hold'; key: HoldKey }
	| { kind: 'page'; by: 1 | -1 }
	| { kind: 'view'; view: SurfaceView }
	| { kind: 'button'; name: PlainButton }
	| { kind: 'play' };

/** The color of a light: a track color (`#rrggbb`) or one with a meaning, at full or low light. Undefined: off. */
export type LightColor = { hex: string; dim?: boolean } | undefined;

export interface SurfaceProfile {
	/** The name shown beside the ring. */
	name: string;
	columns: number;
	rows: number;
	/** What moves the levels: faders stay where a hand left them, encoders have no position. */
	levels: 'faders' | 'encoders';
	/** Messages that give the surface to us, and those that give it back. */
	enter: readonly number[][];
	leave: readonly number[][];
	read(bytes: readonly number[]): SurfaceAction | undefined;
	/**
	 * A control left to the song: `.knob(cc)`, `.midiin()` and MIDI learn hear it. A pot is one, but for the time it is
	 * on a device.
	 */
	forSong?(bytes: readonly number[]): boolean;
	/** The messages of a light; none for a button without one. */
	light(target: LightTarget, color: LightColor): number[][];
	/** The text of the device's screen, for a device whose screen takes text over MIDI. */
	screen?(lines: readonly [string, string]): number[][];
	/** What the screen says while fader or pot `index` moves: the part or the control, and its value. */
	levelText?(control: 'fader' | 'pot', index: number, name: string, value: string): number[][];
}

/** The bytes of a control change on a channel counted from 0. */
export function cc(channel: number, controller: number, value: number): number[] {
	return [0xb0 | channel, controller, value];
}

/** The bytes of a note on, on a channel counted from 0. */
export function noteOn(channel: number, note: number, velocity: number): number[] {
	return [0x90 | channel, note, velocity];
}
