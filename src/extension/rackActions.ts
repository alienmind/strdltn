// What the Rack's host (rack.ts) needs of the rest of the extension: the song in front, its engine, the pads and the MIDI of
// this machine.
import type { Song } from '#host';
import type { CatalogItem, FunctionDoc } from '../shared/catalog';
import type { Edits } from '../shared/chains';
import type { ToDevices } from '../shared/devices';
import type { Switch } from '../shared/switch';
import type { MachineControls } from './machine';
import type { MidiBridge } from './midi';
import type { PadTaps } from './padTaps';
import type { Session } from './session';

export interface RackActions {
	/** The song the Faders view shows: the Rack shows a part of the same song. */
	front(): Song | undefined;
	/** A slider moved live, through the path of a fader: the engine changes the sound, the code follows. */
	moveSlider(document: Song, index: number, value: string): void;
	/** Evaluates the song again where it plays. */
	evaluate(document: Song): void;
	isPlaying(document: Song): boolean;
	/** The engines of `document` send the spectrum of the parts tagged `labels`; every other engine stops. */
	spectrum(document: Song | undefined, labels: string[]): void;
	/** Puts the cursor at an offset of the song. */
	reveal(document: Song, offset: number): void;
	/** To the Devices view's page (not to a device taken out into a tab). */
	post(message: ToDevices): void;
	/** The piano roll or step sequencer of a part, over the Devices view. */
	openClip(document: Song, chain: number): void;
	/** The pads played by hand. */
	taps(): PadTaps;
	/** The sound list: the drum machines that have a part's sounds, and the pads of a drum machine. */
	catalog(): readonly CatalogItem[];
	/** MIDI map mode of every Rack (`mapMode`: MAP of Music Controls, Escape in the page), REC IN, and the part armed. */
	machine: MachineControls;
	/** The next CC (a knob) or note on (a pad) of MIDI input, for map mode: undefined after the wait, 'noMidi' where MIDI does not load, 'cancelled' when map mode ended or another learn started. */
	midi: Pick<MidiBridge, 'captureCC' | 'captureNote'>;
	/** The parts to show when they are not chosen one by one: every part, or those that play. */
	shown(document: Song, count: number): number[] | undefined;
	/** A of a part: arms its recording with no editor open, or ends the take. */
	armPart(document: Song, chain: number): void;
	/**
	 * Upstream's reference of every function (`dist/functions.json`): the Rack gives a call it has no component for a
	 * card with a control per declared argument. Every read and write takes the same list, so a card id means one card.
	 */
	signatures(): readonly FunctionDoc[];
	/** The + picked a function (`acid()`): its call, and its definition when the song has none. Undefined: not a function. */
	addFunction(text: string, chain: number, kind: string): Edits | undefined;
	/** The clip of a part in clip form that plays now (or the first): what its Sequence card shows. */
	playingClip(document: Song, chain: number): string | undefined;
	/** The page of the song's editor, when it is ready: it evaluates the song and says what the calls of a part did. */
	session(document: Song): Session | undefined;
	/** `strdltn.devices.animations`. */
	animations: Pick<Switch, 'value' | 'onChange'>;
	/** The Devices view can be seen. Hidden, it has no page (not retained), and a page that comes says `ready`. */
	visible(): boolean;
}
