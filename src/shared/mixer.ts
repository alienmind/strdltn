// Messages between the extension host and the Mixer view. Both sides import this file.
import type { MixerModel } from './chains.ts';
import type { ClockSnapshot } from './controls.ts';
import type { Lfo, LfoInCode } from './lfo.ts';
import type { SongPerformance } from './macros.ts';
import type { MidiDevice, MidiRoute } from './midiRoutes.ts';
import type { ScopeFrame } from './protocol.ts';

/** The three views of the Faders view: the parts with their MIDI strips, the parts alone, the MIDI routing alone. */
export type MixerViewMode = 'all' | 'chains' | 'midi';

/** What the MIDI strips and the LFO chips are drawn from. Sent with every model. */
export interface MixerRouting {
	routes: MidiRoute[];
	devices: MidiDevice[];
	lfos: LfoInCode[];
	/** The MIDI outputs of this machine, for `+ device`. */
	ports: string[];
	/** False where the extension host is not on the user's machine (a Codespace): no hardware MIDI. */
	midiAvailable: boolean;
}

export type ToMixer =
	/**
	 * The song in front and its model. `model` is undefined when no song was in front yet.
	 * `error` says the code does not parse right now; `model` is then the last one that did.
	 */
	| { type: 'model'; song?: string; model?: MixerModel; error?: string; routing?: MixerRouting }
	/** The song's macros and snapshots, and the name of each slider of the model (`sliderKeys`), by index. */
	| { type: 'performance'; performance: SongPerformance; keys: string[]; morph?: { slot: number; amount: number } }
	/** Notes went out to these device strips (`port#channel`) just now: their LEDs flash. */
	| { type: 'midiActivity'; keys: string[] }
	/** The scheduler's clock of the song in front, for the LFO preview. Undefined when it stops. */
	| { type: 'clock'; clock?: ClockSnapshot }
	/** Switches the view, as a click on ALL, CHAINS or MIDI. For the integration test. */
	| { type: 'view'; view: MixerViewMode }
	/** Unfolds stack groups by part name (and members as `<part>/<member index>`), folds the others. For the integration test. */
	| { type: 'groups'; open: string[] }
	/** Folds and unfolds strips by name, as a click would. For the integration test. */
	| { type: 'show'; unfold: string[] }
	/** The waves of the song's inline scopes. The page draws each under the strip it is in. */
	| { type: 'scopes'; scopes: ScopeFrame[] }
	/** Whether the song shown plays. The scopes go flat when it stops. */
	| { type: 'playing'; on: boolean }
	/** A slider moved live in the song (a drag, a knob), before the code says so. By where its number starts. */
	| { type: 'sliderLive'; from: number; value: number }
	/** Where a knob that waits for pickup is, for a dim second handle on its fader. Undefined: it caught the slider. */
	| { type: 'knobGhost'; from: number; value?: number }
	/** The slider whose number starts at `from` waits for a CC: its knob button is red. Undefined: none waits. */
	| { type: 'knobLearning'; from?: number };

export type FromMixer =
	| { type: 'ready' }
	/** The knob button of a fader: MIDI learn for that slider. */
	| { type: 'knob'; index: number }
	/** "Remove all knobs": every `.knob(...)` and the snippet out of the song. */
	| { type: 'unmapKnobs' }
	/** Put the cursor of the editor at the start of a chain. */
	| { type: 'reveal'; chain: number }
	/** A cable from the duck jack of `from` dropped on the strip of `to`. `move`: the orbit of a cable pulled off another strip. */
	| { type: 'duck'; from: number; to: number; move?: number }
	/** A cable pulled off its strip and dropped on nothing. */
	| { type: 'unduck'; from: number; orbit: number }
	/** M or S of a member of a `stack(...)` (`StackMember.index`): the host writes or takes off `.hush()`. */
	| { type: 'member'; member: number; button: 'mute' | 'solo' }
	/** M or S of a chain clicked: the host flips `_` or `S` in its label. */
	| { type: 'toggle'; chain: number; button: 'mute' | 'solo' | 'gain' | 'scope' }
	/** Sets or clears `// @color <name>` above chain `chain`. */
	| { type: 'setColor'; chain: number; color?: string }
	/** Writes auto-assigned `// @color <name>` comments for all chains that lack one. */
	| { type: 'assignColors' }
	/** A fader moved: the slider by its index in the model, and the number as it is to be written. */
	| { type: 'slider'; index: number; value: string }
	/** A Browser item (synth, firmware, drum, sample, snippet) dropped onto the Mixer to append as a new track. */
	| { type: 'dropItem'; id?: string; index?: number; text?: string }
	/** The pointer came into the Mixer from outside its page; `onStrips`: over the strips. The host's drop relay reads it. */
	| { type: 'pointerEnter'; onStrips: boolean }
	/** What the page shows, after it has drawn. For the integration test. */
	| {
			type: 'state';
			strips: { name: string; unfolded: boolean; faders: number }[];
			cables: number;
			/** The stroke color each sidechain cable is drawn with. */
			cableColors: string[];
			/** Every strip ends inside the strips area, M, S, scope and jack included. */
			fits: boolean;
			/** The strips area scrolls up and down: the panel is too low for the strips and the cables under them. */
			scrolls: boolean;
			/** The view shown: ALL, CHAINS or MIDI. */
			view?: MixerViewMode;
			/** The MIDI device strips drawn, with how many purple cables end on each. */
			devices?: { key: string; cables: number }[];
			midiCables?: number;
			/** The Codespaces note is shown. */
			midiNote?: boolean;
			/** Macro knobs drawn, and how many have at least one slider. */
			macros?: number;
			macrosMapped?: number;
			/** Snapshot slots drawn, and how many hold values. */
			snapshots?: number;
			snapshotsFilled?: number;
			/** LFO chips drawn on the strips. */
			lfos?: number;
			/** The stack groups drawn: the part, unfolded or not, and the member strips inside with their M and S. */
			groups?: { name: string; open: boolean; members: { name: string; muted: boolean; mutable: boolean; open: boolean; faders: number; cables: number }[] }[];
	  }
	/** A purple cable from the midi jack of `chain` dropped on a device strip. */
	| { type: 'midiRoute'; chain: number; port: string; channel: number }
	/** A purple cable pulled off and dropped on nothing. */
	| { type: 'unmidi'; chain: number }
	/** `+ device`: a strip for a port and channel; `remove` takes a strip no part uses away. */
	| { type: 'midiDevice'; port: string; channel: number; remove?: boolean }
	/** The channel of a device strip changed: the parts routed to it follow. */
	| { type: 'midiRetune'; port: string; from: number; to: number }
	/** Apply in the LFO drawer: slider `slider` of part `chain` (every use without one) becomes the LFO. */
	| { type: 'lfo'; slider: number; chain?: number; lfo: Lfo }
	/** A new shape, rate or range for LFO `index` (`readLfos`), or Remove LFO (`lfo` undefined). */
	| { type: 'lfoEdit'; index: number; lfo?: Lfo }
	/** A macro knob turned to `value` (0 to 1). */
	| { type: 'macro'; macro: number; value: number }
	/** Map mode: slider `slider` clicked while macro `macro` is chosen. Clicked again, it leaves. */
	| { type: 'macroMap'; macro: number; slider: number }
	/** A mapping's range, its removal, or the macro's name. */
	| { type: 'macroEdit'; macro: number; key?: string; min?: number; max?: number; remove?: boolean; name?: string }
	/** A snapshot slot: store every slider's value, recall it, or clear it. */
	| { type: 'snapshot'; slot: number; action: 'store' | 'recall' | 'clear' }
	/** Morph toward snapshot `slot`, `amount` from 0 to 1. */
	| { type: 'morph'; slot: number; amount: number }
	| { type: 'log'; message: string };
