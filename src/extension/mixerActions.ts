// What the Faders (mixer.ts) ask of the tool around them: the engine of the song, its text, the other views.
import type { Song } from '#host';
import type { MixerChain } from '../shared/chains';
import type { ControlsState, TransportAction } from '../shared/controls';
import type { Switch } from '../shared/switch';
import type { FadersExtras } from './fadersExtras';
import type { MachineControls } from './machine';

export interface MixerActions {
	/** Moves the part with this label, strip `from`, in front of strip `before` in the song. */
	movePart(document: Song, label: string, from: number, before: number): void;
	/** Puts the cursor at an offset of a song, in whichever editor shows it. */
	reveal(document: Song, offset: number): void;
	/** Gives a slider move to the engine of the song, which changes the sound and writes the number; false when none has it. */
	moveSlider(document: Song, index: number, from: number | undefined, value: string): boolean;
	/** Evaluates the song again when it is playing, so a mute or solo is heard at once. */
	evaluate(document: Song): void;
	/** MIDI learn for the slider whose number starts at `from`; `toggle` takes a knob that is there off instead. */
	learnKnob(document: Song, from: number, toggle?: boolean): Promise<void>;
	/** Plays, stops, records or renders the song, as the buttons of Music Controls ask. Stop comes also with no song. */
	transport(document: Song | undefined, action: Exclude<TransportAction, 'undo' | 'redo'>): void;
	isPlaying(document: Song): boolean;
	/** Record is on, or a render is being made, for the song. */
	busy(document: Song): { recording: boolean; rendering: boolean };
	/** What Music Controls show changed. */
	controls(state: ControlsState): void;
	/** The speaker guard: the LIM button of the Master strip. */
	limiter?: Switch;
	/** What the strips show on demand: jacks with cables, scopes. */
	extras?: FadersExtras;
	/** The machine's settings in Music Controls (MAP, recording); MAP also maps faders here. */
	machine?: MachineControls;
	/** A of a strip: arms the part's recording with no editor open, or ends the take. */
	armPart?(document: Song, chain: number): void;
	/** Whether the active document currently has an evaluation error. */
	hasError?(document: Song): boolean;
	/** A Browser item was dropped onto the Mixer to append as a new chain. */
	dropItem?(document: Song, info: { id?: string; index?: number; text?: string }): Promise<void>;
	/** The pointer came into the Mixer's strips: the drop relay of the Browser decides whether it was a drop. */
	pointerEntered?(document: Song): void;
	/** Record Automation or Re-enable Automation, from Music Controls. */
	automation?(document: Song | undefined, action: 'record' | 'reenable'): void;
	/** What the automation buttons of Music Controls show for a song. */
	automationState?(document: Song | undefined): { armed: boolean; overridden: boolean };
	/** The Faders view can be seen. The streams that only animate it (clock, live sliders, meters) are not posted otherwise. */
	visible?(): boolean;
	/** The song the Faders show changed. */
	frontChanged?(): void;
	/** The parts whose strips are shown, among `chains` of the song as last read: those the editor's cursor or selection touches. */
	sight?(document: Song, chains: readonly MixerChain[]): number[];
	/** Other strips are shown: the engine meters their parts. */
	sightChanged?(): void;
}
