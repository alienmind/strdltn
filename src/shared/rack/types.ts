// The types of the Rack's model: the cards of a part as readRack (read.ts) builds them, and what the model takes in.
import type { FunctionDoc } from '../catalog.ts';
import type { FilterSpec } from '../filterCurve.ts';
import type { SharedCode } from '../follow.ts';
import type { Face } from './faces.ts';
import type { ChainPiece } from './summary.ts';

export type RackSection = 'pattern' | 'source' | 'audio' | 'send' | 'other';

/**
 * A function as upstream's reference declares it (`dist/functions.json`): its name, its synonyms, its arguments with
 * their types and descriptions, and the file it is in. The Rack gives every call it does not know a card from this.
 */
export type Signature = Pick<FunctionDoc, 'name' | 'synonyms' | 'params' | 'file'> & { /** What the + says for it, where that is more than its name. */ title?: string };
export type SignatureParam = NonNullable<FunctionDoc['params']>[number];

/** What a knob turns between, and its name on the card. `text`: the argument is shown as code, not as a knob. */
export interface ParamSpec {
	label: string;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	text?: boolean;
	/** What the number counts, said after it: `s`, `Hz`, `dB`, `st` (semitones). */
	unit?: string;
	/** The names the argument takes, upstream's default first: the card offers them as a menu. */
	options?: readonly string[];
}

export interface RackParam {
	/** The name the code wants when the Rack writes it: `lpq`, also when the code wrote `resonance`. `fast#0` for the first argument of a card of one call. */
	name: string;
	/** The call as the code writes it, when it does. */
	call?: string;
	label: string;
	/**
	 * `slider`: a `slider(...)` or a constant holding one, which moves live. `literal`: a plain number, written on
	 * mouse-up. `modulated`: a pattern or a signal, which the knob does not touch. `text`: a name (`s`, `vowel`).
	 * `missing`: the card has no such call or argument yet; a knob turned writes it.
	 */
	kind: 'slider' | 'literal' | 'modulated' | 'text' | 'missing';
	value?: number;
	/** The argument as it is in the code. */
	text?: string;
	/** The slider's index in the model (`MixerSlider.index`). */
	slider?: number;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	/** As `ParamSpec.unit`. */
	unit?: string;
	/** The names it takes, for the menu of a `text` or a `missing` one. */
	options?: readonly string[];
	/** The LFO drawer wrote this one: it can be changed there, or taken out. */
	lfo?: true;
	/** Where the argument is in the code. */
	from?: number;
	to?: number;
	/** The list of values a `modulated` one follows, `"<0.2@4 0.5>"`, here or in the const it names: the curve window draws it. */
	list?: { text: string; from: number; to: number; shared?: SharedCode };
	/** The argument is in a const or a helper of the song: an edit changes every part that reads it. */
	shared?: SharedCode;
	/** In the body of a function: the arguments of it that are read here. Each part that calls it gives them, so no knob writes over them. */
	args?: string[];
	/** A missing argument of a call: written at `at`, between `before` (`, `) and `after`. Without it a missing knob is a new call. */
	insert?: { at: number; before: string; after?: string };
}

export interface RackCall {
	name: string;
	/** From the `.` before the name to the closing parenthesis. Inside a comment when the card is bypassed. */
	from: number;
	to: number;
	/** A call of a const or a helper (follow.ts): its code with the part's arguments in place, and where the part goes on. */
	followed?: { text: string; after: number };
}

export interface RackCard {
	/**
	 * The component's card kind for a card of a component (`lpf`, `adsr`, `delay`) or of a call the Rack places by
	 * name (`coarse`); `p<n>` for the nth pattern call; `source`, `src<n>` for the Source; `o<n>` for others. A bypassed
	 * one gets `~<n>`.
	 */
	id: string;
	/** The component's card kind, or the call's name as upstream's reference names it (`distort` for `.dist()`). */
	kind: string;
	title: string;
	section: RackSection;
	/** Its place in the sound: superdough's order for audio and sends, the code's for pattern FX. */
	order: number;
	bypassed: boolean;
	calls: RackCall[];
	params: RackParam[];
	/** The block comment that holds a bypassed card. */
	comment?: { from: number; to: number };
	/** Bypass and Pin are offered: not for the Source, a duck or an orbit. */
	bypassable: boolean;
	/** The order of the code is heard: it can change places with the others of its section. The engine has an order of its own for the sound effects. */
	movable?: true;
	/** A component's card: the calls it stands for as the code writes them, in code order, once each. */
	resolves?: string[];
	/** The control a modulator (`lfo`, `env`, `bmod`) moves: the one it names, else the one before it in the chain. */
	target?: string;
	/** Where a modulator's code takes the name of the control it is mapped to, and what goes around it. */
	mapPlace?: { from: number; to: number; before: string; after: string };
	/** Only SuperDirt hears it: the browser's engine has no use for the call. */
	silent?: boolean;
	/** The picture of what the call did to the notes, for a pattern function without a component (faces.ts). */
	face?: Face;
	/** A call of a function the song declares: its name, who calls it, whether it has devices inside, and whether they are shown. */
	own?: { name: string; users: string[]; inside: boolean; open: boolean };
	/** What the card does, from upstream's reference (help.ts): the host adds it to the cards it sends. */
	help?: CardHelp;
}

export interface CardHelp {
	/** One line on the device, for a card of several calls. */
	summary?: string;
	/** The help of each documented call, by the name the code wrote. */
	docs: { doc: FunctionDoc; asked: string }[];
	/** The calls the reference does not know, as the code writes them: `myfx(3, "up")`. */
	unknown: string[];
}

export interface RackAddable {
	kind: string;
	title: string;
	section: RackSection;
	/** The family of a pattern function (faces.ts): a heading of the menu. */
	group?: string;
}

export interface Rack {
	chain: number;
	name: string;
	label: string;
	color?: string;
	cards: RackCard[];
	/** The part's chain as short pieces of code, in the order of the code: the row of a folded Rack. */
	pieces: ChainPiece[];
	/** The filter cards as one curve, when the part has a filter or a vowel. */
	filter?: FilterSpec;
	/** What `+ Add effect` offers: audio and send cards the part does not have, every pattern FX, then documented controls. */
	addable: RackAddable[];
}

/** A card a component makes of the calls it claims. */
export interface ComponentCard {
	/** The card's id and kind: the method the component is named after (`lpf`), or the call that heads the card. */
	kind: string;
	title: string;
	/** One line on what the device does, first in the help over its title. */
	summary: string;
	section: RackSection;
	order: number;
	/** The calls it claims, by the name the Rack writes, in the order of its knobs. Their ranges are in ranges.ts. */
	calls: readonly string[];
	/** Other names of those calls, for when upstream's reference is not there to say its synonyms. */
	aliases?: Readonly<Record<string, string>>;
	/** The calls `+ Add effect` appends. */
	add?: string;
	bypassable?: false;
	/** How many of the first `calls` show a knob before the code writes them (3 when not said). */
	shown?: number;
}

/**
 * A component of the Rack, named after the method it stands for (`lpf`, `adsr`, `delay`). Its file in components/
 * declares the calls it claims; the page draws its cards with src/devices/components/<method>.ts when there is one,
 * else as generic cards.
 */
export interface RackComponentSpec {
	method: string;
	cards: readonly ComponentCard[];
}

export interface RackChange {
	card: string;
	param: string;
	value: number;
}
