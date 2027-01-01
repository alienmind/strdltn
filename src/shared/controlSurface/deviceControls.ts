// The devices of a part under the encoders of a control surface: a part's Rack as a row of devices, the one picked, and
// its controls 8 at a time. An encoder or a pot turns a control as the knob of its card does (knobMath.ts): the same
// range, scale and step.
import type { RackView } from '../devices.ts';
import { type Pickup, pickup } from '../knob.ts';
import { fromNorm, type KnobRange, originNorm, toNorm } from '../knobMath.ts';
import { melodyClaims } from '../rack/calls.ts';
import { shownPattern, shownValue } from '../rack/shownValue.ts';
import { soundOf } from '../rack/envelopeCard.ts';
import { soundTitle } from '../rack/soundWave.ts';
import type { RackCard, RackParam } from '../rack/types.ts';
import { type DrumView, drumView, padPage, rowControls } from './drumRows.ts';

/** The controls a surface has at once: Push's encoders, a Launchkey's pots. */
export const PAGE = 8;
/** The card of a drum part's pads, which the page draws in place of its `bank` card. */
export const DRUM_RACK = 'drum-rack';

export interface DeviceControl {
	card: string;
	param: string;
	label: string;
	value: number;
	/** Its value where the code says none. */
	def: number;
	range: KnobRange;
	/** The value as the card shows it, or the code of a pattern that moves it. */
	text: string;
	/** Why no hand can turn it. */
	fixed?: string;
	slider?: number;
	/** Names to choose from: `value` is the place of one. */
	options?: readonly string[];
}

export interface SurfaceDevice {
	id: string;
	title: string;
	off: boolean;
	/** It can be switched on and off. */
	switches: boolean;
	/** It can change places with its neighbors: the order of the others is the engine's. */
	moves?: true;
}

export interface DeviceView {
	/** The part: `<song>#<part>`. */
	key: string;
	part: string;
	color?: string;
	/** Every device of the part, in the order of the Rack, and the place of the picked one. */
	devices: SurfaceDevice[];
	picked: number;
	card?: RackCard;
	/** The page shown of the picked device's controls, from 0, and how many it has. */
	page: number;
	pages: number;
	/** Each page by the name of its first control. */
	banks: string[];
	/** The picked device has the display to itself. */
	open: boolean;
	controls: DeviceControl[];
	/** In place of the device: the step a finger is on, whose controls these are. */
	step?: string;
	/** The pads while the picked device is the Drum Rack. Open, its pages are the pads' and the controls the row of the picked pad. */
	drum?: DrumView;
}

/** As the Rack names it: the card of the sound says what makes it, not the call. */
const titleOf = (card: RackCard) => (card.title === 's' || card.title === 'sound' ? soundTitle(soundOf([card])) : card.title);

/** The devices a surface shows: the cards the Rack draws, with the Drum Rack first in a drum part. */
function cardsOf(view: RackView): { device: SurfaceDevice; card?: RackCard }[] {
	const claimed = new Set([...(view.drums?.claims ?? []), ...(view.generator?.kind === 'melody' ? melodyClaims(view.cards) : [])]);
	const cards = view.cards.filter((card) => !claimed.has(card.id)).map((card) => ({ device: { id: card.id, title: titleOf(card), off: card.bypassed, switches: !!card.bypassable, ...(card.movable ? { moves: true as const } : {}) }, card }));
	return view.drums ? [{ device: { id: DRUM_RACK, title: 'Drum Rack', off: false, switches: false } }, ...cards] : cards;
}

/** A menu of names as an encoder turns it: the first is what the code plays when it says none. */
function choiceOf(card: RackCard, param: RackParam, options: readonly string[], live: LiveValue): DeviceControl {
	const written = param.text?.trim().replace(/^(['"`])(.*)\1$/, '$2');
	const at = written === undefined ? 0 : options.indexOf(written);
	const value = live(card.id, param) ?? Math.max(0, at);
	const fixed = card.bypassed ? `${card.title} is bypassed` : at < 0 ? `it follows ${written}` : undefined;
	return { card: card.id, param: param.name, label: param.label, value, def: 0, range: { min: 0, max: Math.max(1, options.length - 1), step: 1 }, text: (at < 0 ? written : options[value]) ?? '', options, ...(fixed ? { fixed } : {}) };
}

function controlOf(card: RackCard, param: RackParam, live: LiveValue): DeviceControl | undefined {
	if (param.options && (param.kind === 'text' || param.kind === 'missing')) return choiceOf(card, param, param.options, live);
	if (param.kind === 'text') return undefined;
	const value = live(card.id, param) ?? param.value ?? param.def;
	const fixed = param.kind === 'modulated' ? `it follows ${param.text ?? 'a pattern'}` : card.bypassed ? `${card.title} is bypassed` : undefined;
	return {
		card: card.id,
		param: param.name,
		label: param.label,
		value,
		def: Math.min(param.max, Math.max(param.min, param.def)),
		range: { min: param.min, max: param.max, ...(param.log ? { log: true } : {}), ...(param.step ? { step: param.step } : {}) },
		text: param.kind === 'modulated' ? shownPattern(param) : shownValue(value, param),
		...(fixed ? { fixed } : {}),
		...(param.slider === undefined ? {} : { slider: param.slider }),
	};
}

/** The value a control has now when the code does not say it yet: a hand is on it. */
export type LiveValue = (card: string, param: Pick<RackParam, 'name' | 'slider'>) => number | undefined;

/** Which device of each part is picked and which page of its controls is shown. */
export class DevicePicker {
	private readonly picks = new Map<string, { id: string; page: number }>();
	/** The pad picked in the Drum Rack of each part. */
	private readonly pads = new Map<string, string>();
	private opened: { key: string; id: string } | undefined;

	view(rack: RackView, live: LiveValue = () => undefined): DeviceView {
		const key = `${rack.song}#${rack.name}`;
		const cards = cardsOf(rack);
		const pick = this.picks.get(key);
		const controls = cards.map(({ card }) => (card?.params ?? []).flatMap((param) => controlOf(card!, param, live) ?? []));
		const found = cards.findIndex(({ device }) => device.id === pick?.id);
		// Until a hand picks one: the first device with something to turn.
		const picked = found >= 0 ? found : Math.max(0, controls.findIndex((list) => list.some((c) => !c.fixed)));
		const id = cards[picked]?.device.id;
		const open = this.opened?.key === key && this.opened.id === id;
		const drum = id === DRUM_RACK && rack.drums ? drumView(rack.drums, this.pads.get(key)) : undefined;
		const all = controls[picked] ?? [];
		const pages = Math.max(1, Math.ceil((drum && open ? drum.pads.length : all.length) / PAGE));
		const page = Math.min(found >= 0 ? pick!.page : 0, pages - 1);
		const card = cards[picked]?.card;
		return {
			key,
			part: rack.name,
			...(rack.color ? { color: rack.color } : {}),
			devices: cards.map(({ device }) => device),
			picked,
			...(card ? { card } : {}),
			page,
			pages,
			banks: Array.from({ length: pages }, (_, i) => all[i * PAGE]?.label ?? ''),
			open,
			controls: drum && open ? rowControls(rack.drums!, drum.pads[drum.picked]?.sound ?? '', live) : all.slice(page * PAGE, (page + 1) * PAGE),
			...(drum ? { drum } : {}),
		};
	}

	pick(key: string, id: string, page = 0): void {
		this.picks.set(key, { id, page });
		if (this.opened?.id !== id) this.opened = undefined;
	}

	/** Gives the display to the picked device. */
	open(view: DeviceView): void {
		const device = view.devices[view.picked];
		if (!device) return;
		this.pick(view.key, device.id, view.drum ? padPage(view.drum) : view.page);
		this.opened = { key: view.key, id: device.id };
	}

	/** The encoders turn the row of this pad, and its page shows. */
	pickPad(view: DeviceView, sound: string): void {
		const at = view.drum?.pads.findIndex((pad) => pad.sound === sound) ?? -1;
		if (!view.drum || at < 0) return;
		this.pads.set(view.key, sound);
		this.pick(view.key, DRUM_RACK, padPage({ ...view.drum, picked: at }));
	}

	/** Back to the row of devices, on the same one. */
	close(): void {
		this.opened = undefined;
	}

	/** The next or the previous 8 controls; past the last ones the next device, unless one is open. False at the end. */
	turn(view: DeviceView, by: 1 | -1): boolean {
		const page = view.page + by;
		const here = view.devices[view.picked];
		if (here && page >= 0 && page < view.pages) this.pick(view.key, here.id, page);
		else {
			if (view.open) return false;
			const next = view.devices[view.picked + by];
			if (!next) return false;
			// Backwards, its last page: `view` holds a page number to the pages there are.
			this.pick(view.key, next.id, by < 0 ? Number.MAX_SAFE_INTEGER : 0);
		}
		return true;
	}
}

/** The first device of the row of 8 that holds the picked one: those over the buttons above the display. */
export const deviceRow = (view: DeviceView): number => Math.floor(view.picked / PAGE) * PAGE;

/** What a move of a control gives: the value to write, or where it waits for the value (0 to 1 of its range). */
export type ControlMove = { write: number } | { waiting: number } | undefined;

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 + Math.abs(b) * 1e-6;

/**
 * The hands on the controls. Everything is counted in shares of the control's scale, so a frequency turns evenly. A pot has a
 * position and takes a control over once it reaches it, as a fader does (levels.ts); an encoder has none.
 */
export class ControlTurns {
	/** Per encoder or pot: the control it is on, the place it left it at, and the pickup of a pot. */
	private readonly states = new Map<number, { key: string; at?: number; pickup: Pickup; position?: number }>();

	private stateOf(index: number, key: string) {
		const old = this.states.get(index);
		if (old?.key === key) return old;
		const position = old?.position;
		const state: { key: string; at?: number; pickup: Pickup; position?: number } = { key, pickup: { engaged: false, ...(position === undefined ? {} : { knob: position }) } };
		this.states.set(index, state);
		return state;
	}

	/** Where the control is. While its value is the one written last, exactly where the hand left it: a step can be wider than a turn. */
	private place(at: number | undefined, { value, range }: DeviceControl): number {
		return at !== undefined && same(fromNorm(range, at), value) ? at : toNorm(range, value);
	}

	encoder(index: number, turn: number, key: string, control: DeviceControl): ControlMove {
		if (control.fixed) return undefined;
		const state = this.stateOf(index, key);
		state.at = Math.min(1, Math.max(0, this.place(state.at, control) + turn));
		const write = fromNorm(control.range, state.at);
		return same(write, control.value) ? undefined : { write };
	}

	pot(index: number, position: number, key: string, control: DeviceControl): ControlMove {
		const state = this.stateOf(index, key);
		state.position = position;
		if (control.fixed) return undefined;
		const step = pickup(state.pickup, { min: 0, max: 1 }, this.place(state.at, control), position);
		state.pickup = step.state;
		if (step.write === undefined) return { waiting: position };
		state.at = step.write;
		return { write: fromNorm(control.range, step.write) };
	}
}

/** Where a control's arc starts and ends, 0 to 1. */
export const arcOf = ({ range, value }: DeviceControl): [from: number, to: number] => [originNorm(range), toNorm(range, value)];
