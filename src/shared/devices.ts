// Messages of the Devices view: between the engine (the webview that plays a song), the extension host, and the
// Devices view in the bottom panel. A firmware runs in the engine's AudioWorklet; the view is another webview, so
// everything goes through the host. See "Devices" in doc/ARCHITECTURE.md.
import type { ArrangementSection } from './controls.ts';
import type { FilterSlope } from './filterCurve.ts';
import type { Lfo } from './lfoShape.ts';
import type { DrumPart, SequenceChange } from './rack/drums.ts';
import type { SampleRef } from './rack/sampler.ts';
import type { PartHit } from './rack/hits.ts';
import type { LensData } from './rack/lens.ts';
import type { ShareForm, ShareRequest } from './rack/extract.ts';
import type { Rack, RackChange } from './rack/types.ts';
import type { Generator } from './generator.ts';
import type { IdleFirmware } from './idleFirmware.ts';

/** A parameter a firmware declared with vibe_params (vibe_wasm_param_info). */
export interface DeviceParam {
	index: number;
	id: string;
	name: string;
	min: number;
	max: number;
	def: number;
	unit: string;
	/** 0 for a continuous value, else the number of steps. */
	steps: number;
}

/** One running copy of a firmware: one per firmware and orbit. */
export interface DeviceInfo {
	/** `<id>@<orbit>`, unique in its engine. */
	key: string;
	id: string;
	orbit: number;
	params: DeviceParam[];
	/** MIDI messages that reached this copy from `.midi("vibefm1:<id>")`, counted since it started. */
	midiIn?: number;
}

/**
 * The devices that `code` can play: a page keeps the copies of a song it played before, and they are not the next
 * song's. A `vibefm1` with no name, a number or a name made by code may be any of them.
 */
export function devicesOf(code: string, devices: DeviceInfo[]): DeviceInfo[] {
	if (!/\bvibefm1\b/.test(code)) return [];
	if (/\bvibefm1\b(?!:[a-z_])/i.test(code)) return devices;
	return devices.filter(({ id }) => code.toLowerCase().includes(`vibefm1:${id.toLowerCase()}`));
}

/** What the view asks of a device. Routed to the engine that runs it. */
export type DeviceRequest =
	/** A panel opened or closed: the firmware draws only while one is open. */
	| { action: 'draw'; key: string; on: boolean }
	/** The view painted the last frame: the next may come (one frame in flight per panel). */
	| { action: 'painted'; key: string }
	| { action: 'param'; key: string; index: number; value: number }
	/** A VIBE_EV_BUTTON (3) or VIBE_EV_ENCODER (4) event, ids as in vibe.h. */
	| { action: 'control'; key: string; event: 3 | 4; id: number; down: number; value: number };

/** A device as the view sees it: with the song that plays it. */
export interface ViewDevice extends DeviceInfo {
	/** Which engine runs it: an id the host gives each one. */
	engine: string;
	song: string;
	/** Track color (`#rrggbb`) of the owning chain in the song, when matched. */
	color?: string;
	/** Owning chain name in the song, when matched. */
	chainName?: string;
	/** Index of the owning chain in the song's parts (`readChains`), when matched: the Rack of that part shows the panel. */
	chain?: number;
}

export type ToDevices =
	/** `idle`: the firmware parts of the songs that have no copy running, shown as a box where the panel would be. */
	| { type: 'devices'; devices: ViewDevice[]; idle?: IdleFirmware[] }
	/**
	 * What this page is. `only`: a tab with one device taken out of the view (`<engine>/<key>`). `out`: in the view, the
	 * devices that are in a tab now.
	 */
	| { type: 'page'; only?: string; out: string[] }
	/** A display frame: 480 x 320 RGB565, row by row, and the parameters' values now. */
	| { type: 'frame'; engine: string; key: string; px: Uint8Array; values: number[] }
	/** The Rack of the part selected in the Faders view or under the editor's cursor. Undefined: no song, or no part. */
	| { type: 'racks'; racks: RackView[]; shared?: SharedView; /** The functions of the song opened, a Rack each. */ bodies?: RackView[] }
	/** What `rackShareForm` asked for: the form of "Make a shared device". `card`: the one it was asked on. */
	| { type: 'shareForm'; chain: number; form: ShareForm; card?: string }
	/** The shared device was made, or why not. */
	| { type: 'shareResult'; refused?: string }
	/** The selected part's spectrum (64 log bands, 0 to 255) and wave form (128 points, -1 to 1), while the Rack is shown. */
	| { type: 'spectrum'; chain: number; bins: number[]; wave?: number[] }
	/** The part's notes, each a little before it is heard. */
	| { type: 'hits'; chain: number; hits: PartHit[] }
	/** Where the song is, while it plays: the devices' pictures run from it. */
	| { type: 'clock'; cycle: number; cps: number }
	/** `strdltn.devices.animations`: whether anything in the devices moves by itself. */
	| { type: 'animations'; on: boolean }
	/** A slider of the song moved live (a fader, a knob, automation): the Rack's knob on it follows. */
	| { type: 'rackLive'; slider: number; value: number }
	/** What the calls of a part did, by card; `waiting`: the song's text is not evaluated yet. */
	| { type: 'lens'; chain: number; cards: LensCards; waiting?: boolean }
	/** MIDI map mode, for every Rack: the MAP button of Music Controls. */
	| { type: 'rackMapMode'; on: boolean }
	/** The part whose Drum Rack the pads of a control surface play. Undefined: none. */
	| { type: 'rackPads'; chain?: number };

/** The functions the song declares, as devices no part has to call, and those of the library it can take. */
export interface SharedView {
	/** `inside`: it has devices to show; `open`: they are shown. */
	functions: { name: string; args: { name: string; about: string }[]; users: string[]; inside: boolean; open: boolean }[];
	ready: { name: string; title: string }[];
}

/** The notes around the call of each card with a face, by the card's id. */
export type LensCards = Readonly<Record<string, LensData>>;

/** What the Rack shows: the part's cards, and the song and whether it plays. */
export interface RackView extends Rack {
	song: string;
	playing: boolean;
	/** The chain is the body of this function, and not a part: an edit changes everyone who calls it. */
	body?: { name: string; users: string[] };
	/** The code does not parse right now: the cards are the last ones that did. */
	stale?: boolean;
	/** What a melody part plays, for its Notes card. */
	generator?: Generator;
	/** A drum part's Sequence and Drum Rack, which stand for its `s` and `bank` cards. */
	drums?: DrumPart;
	/** The part's MIDI out and in as the code says, and the ports of this machine, for the MIDI button. */
	midi?: RackMidi;
	/** The part's label says muted (`_$kick`) or soloed (`S$kick`): the M and S at the Rack's left. */
	muted?: boolean;
	solo?: boolean;
	/** The part is armed for recording (its A button): how far the take is. */
	armed?: 'waiting' | 'countIn' | 'recording';
	/** A drum part's `// @pads` notes, by sound (src/shared/padMap.ts): the pads show them. */
	pads?: Record<string, number>;
	/** The pads were tapped and the taps are not written yet. */
	tapped?: boolean;
	/** The CC of each slider mapped to a MIDI knob (`.knob(cc)`), by the slider's index: badges in map mode. */
	ccs?: Record<number, number>;
	/** The sample file of a part with a Sampler card, for its waveform, or why there is none. */
	sample?: SampleRef;
	/** The song's cycles a second (`rackCps`): the Rack's pictures run at it. */
	cps?: number;
	/** The song's sections, or the bars the views show without any: how long a curve of values starts, and the names over it. */
	sections?: ArrangementSection[];
	/** The names of the other parts on this part's orbit, for the Orbit card. */
	orbitPeers?: string[];
}

export interface RackMidi {
	out?: { port: string; channel: number };
	in?: string;
	outputs: string[];
	inputs: string[];
	/** MIDI is not available on this computer: the build has no binary for it. */
	missing?: boolean;
}

/** What the Rack's page drew, for the integration test. */
export interface RackPageState {
	part?: string;
	cards: { id: string; title: string; bypassed: boolean; knobs: number }[];
	/** The filter curve is drawn, with its dB at each band's cutoff as the page computed it. */
	curve?: { bands: { type: string; freq: number; db: number }[]; slope: string };
	/** Spectrum frames that reached the page, and how many of the last one's bands were not 0. */
	spectrumFrames: number;
	spectrumNonzero: number;
	/** Wave frames the Rack's scope card drew. */
	scopeFrames: number;
	/** The cards whose picture of the notes was drawn, with how many notes each has after its call. */
	lens?: Record<string, number>;
}

/** The three states of a firmware panel's fold arrow, in the order it goes through them. */
export type PanelFold = 'open' | 'knobs' | 'slice';

export type FromDevices =
	| { type: 'ready' }
	| ({ type: 'request'; engine: string } & DeviceRequest)
	/** Take a device out of the view into an editor tab. */
	| { type: 'takeOut'; engine: string; key: string }
	/** Copies a `.vp(id, val)` snippet to the clipboard from a knob context menu. */
	| { type: 'copyText'; text: string }
	/**
	 * "Insert slider" on a knob: `const <NAME> = slider(...)` above the part that plays the device, and
	 * `.vp("<id>", <NAME>)` on it, in one undo step.
	 */
	| { type: 'insertSlider'; engine: string; key: string; index: number; value: number }
	/** `open`: the screen draws. `fold`: the panel open (screen and knobs), its knobs only, or a slice with its name. */
	| { type: 'state'; panels: { key: string; open: boolean; fold: PanelFold; frames: number; where: string; color?: string }[]; rack?: RackPageState; racks?: number; idle?: { id: string; part: string; where: string }[] }
	/** A Rack knob turned (`move`) or let go (`end`). A slider moves live on `move`; a plain number is written on `end`. */
	| { type: 'rackKnob'; changes: RackChange[]; phase: 'move' | 'end'; chain?: number }
	| { type: 'rackPin'; card: string; param: string; chain?: number }
	/** A wave of the LFO drawer on a knob; without `lfo`, what it replaced comes back. */
	| { type: 'rackLfo'; card: string; param: string; lfo?: Lfo; chain?: number }
	/** `remove`: takes the card out of the part. */
	| { type: 'rackBypass'; card: string; remove?: boolean; chain?: number }
	/** The devices inside a function of the song, shown or put away. */
	| { type: 'rackBody'; name: string; on: boolean; chain?: number }
	/** "Make a shared device": the calls of the part to pick from, then the function asked for. */
	| { type: 'rackShareForm'; card?: string; chain?: number }
	| { type: 'rackShare'; request: ShareRequest; chain?: number }
	/** "Put it into the part again": the call of a function becomes the calls it stands for. */
	| { type: 'rackPutBack'; card: string; chain?: number }
	/** The pattern FX cards in their new order, by id. */
	| { type: 'rackOrder'; order: string[]; chain?: number }
	/** `+ Add effect`, or a double click on the filter curve (with the frequency clicked). */
	| { type: 'rackAdd'; kind: string; /** The card it takes the place of. */ replace?: string; values?: Record<string, number>; chain?: number }
	| { type: 'rackSlope'; slope: FilterSlope; chain?: number }
	/** A choice of a card's menu, written as a string; `raw`: a list of numbers, written as it is. */
	| { type: 'rackModMap'; card: string; control: string; chain?: number }
	| { type: 'rackCurve'; card: string; param: string; value: string; chain?: number }
	| { type: 'rackText'; card: string; param: string; value: string; raw?: boolean; chain?: number }
	/** A type picked on the Distort card: `.disttype("<type>")`. */
	| { type: 'rackDistType'; card: string; distType: string; chain?: number }
	/**
	 * The Racks in sight want their part's spectrum and wave (or none does). `chains`: the parts of the Racks in sight;
	 * without it, every Rack shown (the integration test's switch).
	 */
	| { type: 'rackSpectrum'; on: boolean; chains?: number[] }
	/** A click on the part's name: the cursor goes there. */
	| { type: 'rackReveal'; chain?: number }
	/** A generator card's Expand: the part's piano roll or step sequencer over the view. */
	| { type: 'rackExpand'; chain?: number }
	/** A pad of the Drum Rack card played by hand, and what was tapped last written into the part (`clip`: the clip shown). */
	| { type: 'rackTap'; sound: string; chain?: number }
	/** The card is drawn: the samples of its pads are loaded before the first tap. */
	| { type: 'rackLoadPads'; sounds: string[]; chain?: number }
	| { type: 'rackCapture'; clip?: string; chain?: number }
	/** The menu of a pad: its row of the Sequence on or off; `clip` is the clip shown. */
	| { type: 'rackPad'; sound: string; clip?: string; chain?: number }
	/** The drum machine button of the Drum Rack card: pick another. */
	| { type: 'rackBank'; chain?: number }
	/** A cell clicked or a ring turned in the Sequence card, on the clip it shows. */
	| { type: 'rackStep'; change: SequenceChange; clip?: string; chain?: number }
	/** A clip tab of the Sequence card: show that clip (undefined: the one playing). */
	| { type: 'rackClip'; clip?: string; chain?: number }
	/** The MIDI button: the part's MIDI out (no port: none) and channel, or its MIDI in (no port: off). */
	| { type: 'rackMidiOut'; port?: string; channel?: number; chain?: number }
	| { type: 'rackMidiIn'; port?: string; chain?: number }
	/** The LED of a generator card: the part's own notes off (kept in a comment) or on. */
	| { type: 'rackGenerator'; chain?: number }
	/** M or S at the Rack's left: the part's label gets or loses `_` or `S`, as in the Faders view. */
	| { type: 'rackToggle'; button: 'mute' | 'solo'; chain?: number }
	/** Map mode: a knob clicked; the host waits for a CC and maps it. */
	| { type: 'rackMap'; card: string; param: string; chain?: number }
	/** L of the part: `.midiin` on REC IN's port, or taken away. */
	| { type: 'rackLive'; chain?: number }
	/** A of the part: armed for recording with no editor open, or the take ended. */
	| { type: 'rackArm'; chain?: number }
	/** A hand on a card, or beside the cards: the encoders of a control surface go to the device touched last. */
	| { type: 'rackTouch'; card?: string; chain?: number }
	/** The title of the Drum Rack: the pads of a control surface play it, or go back to the Session. */
	| { type: 'rackPads'; on: boolean; chain?: number }
	/** Map mode: a pad clicked; the host waits for a note on and writes `// @pads <sound>=<note>`. */
	| { type: 'rackPadMap'; sound: string; chain?: number }
	/** Escape ended map mode in the page. */
	| { type: 'rackMapMode'; on: boolean }
	/** A shared device: written from the library, called by a part the host asks for, shown in the code, or taken out. */
	| { type: 'sharedAdd' | 'sharedUse' | 'sharedShow' | 'sharedRemove'; name: string }
	| { type: 'log'; message: string };

export type SharedMessage = Extract<FromDevices, { type: `shared${string}` }>;
export const isSharedMessage = (message: FromDevices): message is SharedMessage => message.type.startsWith('shared') && 'name' in message && typeof message.name === 'string';
