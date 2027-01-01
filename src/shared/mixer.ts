// Messages between the extension host and the Mixer view. Both sides import this file.
import type { MixerModel } from './chains.ts';
import type { ClockSnapshot } from './controls.ts';
import type { FadersExtra } from './fadersView.ts';
import type { Lfo, LfoInCode } from './lfo.ts';
import type { SongPerformance } from './macros.ts';
import type { ScopeFrame } from './protocol.ts';
import type { BusCall } from './songParts.ts';

export type ToMixer =
	/**
	 * The song in front and its model. `model` is undefined when no song was in front yet.
	 * `error` says the code does not parse right now; `model` is then the last one that did. `lfos`: the LFO chips.
	 */
	| { type: 'model'; song?: string; model?: MixerModel; error?: string; lfos?: LfoInCode[]; buses?: Record<number, BusCall[]>; gains?: Record<number, string> }
	/** The song's macros and snapshots, and the name of each slider of the model (`sliderKeys`), by index. */
	| { type: 'performance'; performance: SongPerformance; keys: string[]; morph?: { slot: number; amount: number } }
	/** The scheduler's clock of the song in front, for the LFO preview. Undefined when it stops. */
	| { type: 'clock'; clock?: ClockSnapshot }
	/** Unfolds stack groups by part name (and members as `<part>/<member index>`), folds the others. For the integration test. */
	| { type: 'groups'; open: string[] }
	/** Folds and unfolds strips by name, as a click would. For the integration test. */
	| { type: 'show'; unfold: string[] }
	/** The parts whose strips are shown, by index in the model: those the editor's cursor or selection touches. The Master always is. */
	| { type: 'sight'; chains: number[] }
	/** The waves of the song's inline scopes. The page draws each under the strip it is in. */
	| { type: 'scopes'; scopes: ScopeFrame[] }
	/** Whether the song shown plays. The scopes go flat when it stops. */
	| { type: 'playing'; on: boolean }
	/** A slider moved live in the song (a drag, a knob), before the code says so. By where its number starts. */
	| { type: 'sliderLive'; from: number; value: number }
	/** Where a knob that waits for pickup is, for a dim second handle on its fader. Undefined: it caught the slider. */
	| { type: 'knobGhost'; from: number; value?: number }
	/** The slider whose number starts at `from` waits for a CC: its knob button is red. Undefined: none waits. */
	| { type: 'knobLearning'; from?: number }
	/** An action of the view's title bar that the page carries out: unfold or fold the strips shown. */
	| { type: 'title'; action: 'expand' | 'collapse' }
	/** The speaker guard is on or off: the LIM button of the Master strip. */
	| { type: 'limiter'; on: boolean }
	/** MIDI map mode (MAP in Music Controls): a click on a fader learns a MIDI knob for it. */
	| { type: 'mapMode'; on: boolean }
	/** `cables`: the strips show their back, with the jacks and the cables, or their front. `scopes`: `strdltn.faders.scopes`. What does not show is not made. */
	| { type: 'extra'; extra: FadersExtra; on: boolean }
	/** L and A of the strips: the chains with `.midiin`, and the chain armed for recording with how far its take is. */
	| { type: 'parts'; live: number[]; armed?: { chain: number; phase: 'waiting' | 'countIn' | 'recording' } };

export type FromMixer =
	| { type: 'ready' }
	/** The LIM button of the Master strip: the speaker guard on or off. Escape in MIDI map mode: map mode off. */
	| { type: 'limiter'; on: boolean }
	| { type: 'mapMode'; on: boolean }
	/** The strips are to be turned around: the faders in front, the jacks and the cables behind. */
	| { type: 'turn' }
	/** Which actions of the view's title bar apply now, after each draw. */
	| { type: 'title'; canFold: boolean; allOpen: boolean; canSaveColors: boolean }
	/**
	 * MIDI learn for a slider. `toggle`: the fader's own knob button, which takes a knob that is there off. A click in
	 * map mode has none: it maps, also over a knob that is there, as map mode does on a Rack knob.
	 */
	| { type: 'knob'; index: number; toggle?: boolean }
	/** Put the cursor of the editor at the start of a chain. */
	| { type: 'reveal'; chain: number }
	/** A strip dragged, or moved from its menu: its part goes in front of part `before`, the number of parts puts it last. */
	| { type: 'movePart'; chain: number; before: number }
	/** A cable from the duck jack of `from` dropped on the strip of `to`. `move`: the orbit of a cable pulled off another strip. */
	| { type: 'duck'; from: number; to: number; move?: number }
	/** A cable pulled off its strip and dropped on nothing. */
	| { type: 'unduck'; from: number; orbit: number }
	/** M or S of a member of a `stack(...)` (`StackMember.index`): the host writes or takes off `.hush()`. */
	| { type: 'member'; member: number; button: 'mute' | 'solo' }
	/** M or S of a chain clicked: the host flips `_` or `S` in its label. */
	| { type: 'toggle'; chain: number; button: 'mute' | 'solo' | 'gain' | 'scope' }
	/** L of a chain: `.midiin` on REC IN's port, or taken away. */
	| { type: 'live'; chain: number }
	/** A of a chain: armed for recording with no editor open, or the take ended. */
	| { type: 'arm'; chain: number }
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
			scopes: number;
			jacks: number;
			/** The stroke color each sidechain cable is drawn with. */
			cableColors: string[];
			/** Every strip ends inside the strips area, M, S, scope and jack included. */
			fits: boolean;
			/** The strips area scrolls up and down: the panel is too low for the strips. */
			scrolls: boolean;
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
