// What a control surface asks of the devices of the part in front: src/extension/surfaceDevices.ts answers it.
import type { DeviceControl, DeviceView } from './deviceControls.ts';
import type { SurfacePads } from './drumPads.ts';
import type { SurfaceKeys, SurfaceSteps } from './notePads.ts';
import type { SettingsPage } from './settingsPage.ts';
import type { HeldStep } from './stepHold.ts';
import type { ClipButton, PlainButton } from './model.ts';
import type { RowRhythm } from '../rack/drums.ts';
import type { SurfaceView } from './viewFront.ts';

/** The Rack of the part in front, for a surface's encoders and pads. */
export interface SurfaceRack {
	/** The view the encoders follow. */
	readonly front: SurfaceView;
	/** Brings a view to the front. */
	show(view: SurfaceView): void;
	/** The devices of the part while the encoders are theirs, undefined while they are the levels'. */
	devices(): DeviceView | undefined;
	pick(id: string): void;
	/** The wheel and Page go through the picked device, or from device to device again. */
	open(on: boolean): void;
	/** Switches a device on or off. */
	bypass(id: string): void;
	/** Takes a device out of the part. */
	remove?(id: string): void;
	/** A device that can move changes places with the one before or after it. */
	move?(id: string, by: number): void;
	bank(page: number): void;
	page(by: 1 | -1): void;
	setControl(control: DeviceControl, value: number): void;
	/** The song has a use of its own for this message of a pot, or MIDI learn waits for one. */
	songHas(bytes: readonly number[]): boolean;
	/** The pads of the Drum Rack while the surface plays them. */
	pads(): SurfacePads | undefined;
	/** `velocity`: 0 to 1, here and below. */
	hit(sound: string, velocity: number): void;
	/** Note mode: the pads are the part's, whatever else a hand does, until the Session has them back. */
	readonly notes?: boolean;
	setNotes?(on: boolean): void;
	/** The notes of the part in Note mode. */
	keys?(): SurfaceKeys | undefined;
	key?(note: number, on: boolean, velocity?: number): void;
	/** A step of the sound of `pads().steps`, on or off. */
	step?(step: number, velocity: number): void;
	/** How many steps the row of that sound has. */
	setLength?(length: number): void;
	/** That row with the steps of a rhythm; `text` is what was set. */
	setRhythm?(rhythm: RowRhythm, text: string): void;
	/** The steps of a note of `keys()` in the clip the hand is on, and one of them on or off. */
	keySteps?(note: number): SurfaceSteps | undefined;
	keyStep?(note: number, step: number, velocity: number): void;
	/** A step silent, or heard again. It stays where it is. */
	muteStep?(held: HeldStep): void;
	/** The encoders are on a step while a finger is on it; undefined: on the device again. True: they were turned. */
	holdStep?(held: readonly HeldStep[]): boolean;
	/** How many steps of a cycle the pads show; the one that is set once more goes back to the row's own. */
	setGrid?(rate: number): void;
	clip?(what: ClipButton): void;
	/** The buttons of the clips and the scale that are lit. */
	lit?(): Partial<Record<PlainButton, boolean>>;
	/** Arms the part, or ends its take. */
	record?(): void;
	readonly recording?: boolean;
	/** The encoders on the Drum Rack turn the row of this pad. */
	pickPad(sound: string): void;
	/** Gives a pad a row in the Sequence or takes it out, switches its row off and on, or the others. */
	changePad(sound: string, what: 'row' | 'mute' | 'solo'): void;
	/** The settings on the display, with an encoder for each; undefined: the devices or the levels again. */
	showSettings?(page: SettingsPage | undefined): void;
	readonly settings?: SettingsPage | undefined;
	/** The clip on the nearest steps, or one sound or note of it. */
	quantize?(only?: string | number): void;
	/** The steps of a pad for another one. */
	copyPad?(from: string, to: string): void;
	/** The steps of this pad in sight, without a sound. */
	choosePad?(sound: string): void;
}
