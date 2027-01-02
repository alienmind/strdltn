// What the screen of a Push shows, as data: eight names under the buttons above the screen, and eight controls over the
// encoders' order, each with its name, its arc and its value. For a part's devices as Push shows a device of Live, for
// the Faders view the parts in the frame and their levels.
import { cardEnvelope, defaultEnvelope, soundOf } from '../../rack/envelopeCard.ts';
import { responseDb, unitToFreq, type FilterSpec } from '../../filterCurve.ts';
import type { RackCard } from '../../rack/types.ts';
import { arcOf, type DeviceControl, deviceRow, type DeviceView, PAGE } from '../deviceControls.ts';
import { hasMore } from '../deviceLights.ts';
import type { Level } from '../levels.ts';
import { rangeOf } from '../levels.ts';
import type { Ring } from '../ring.ts';
import type { SurfaceSession } from '../sessionPads.ts';

export interface ScreenName {
	text: string;
	color: string;
	/** The picked one: filled with its color. */
	on?: boolean;
	off?: boolean;
}

export interface ScreenCell {
	name: string;
	value: string;
	color: string;
	/** The lit piece of the arc, 0 to 1. Undefined: nothing to turn, the text alone. */
	arc?: [from: number, to: number];
	/** A choice has no arc: the names that come next, under the chosen one. */
	next?: string[];
	/** It is on or off. */
	on?: boolean;
	/** A finger is on its encoder. */
	held?: boolean;
}

export interface ScreenPage {
	names: (ScreenName | undefined)[];
	/** In place of the names: whose controls these are. */
	title?: string;
	/** Under the controls, over the buttons below the screen: the parts. */
	lower: (ScreenName | undefined)[];
	/** How loud each part under the controls is now, 0 to 1. */
	levels?: number[];
	cells: (ScreenCell | undefined)[];
	/** The curve of the device, 0 to 1 from the left, right of the controls when they leave room. */
	curve?: { heights: number[]; color: string };
	/** In place of the controls, when there are none to turn yet. */
	hint?: string;
	/** Over the controls, for a moment. */
	message?: string;
	/** In place of the controls: the marked entry of a menu. */
	big?: { title: string; line: string };
	/** More controls or devices to the left and to the right, by the Page buttons. */
	more?: { left: boolean; right: boolean };
}

export type ScreenView = { kind: 'logo' } | { kind: 'text'; title: string; line: string } | ({ kind: 'page' } & ScreenPage);

/** A part without a color of its own. */
const PLAIN = '#8a93a6';
const POINTS = 96;
/** The most controls that leave room for the curve beside them. */
export const CURVE_CELLS = 5;

/** What a page shows besides its own controls. */
export interface ScreenFrame {
	session: Pick<SurfaceSession, 'parts'>;
	ring: Pick<Ring, 'column'>;
	/** The column of the part whose devices show. */
	selected?: number | undefined;
	/** The encoders with a finger on them. */
	fingers: ReadonlySet<number>;
}

const COLUMNS = Array.from({ length: PAGE }, (_, i) => i);

/** The parts in the frame, over the buttons that select them. */
const partNames = ({ session, ring, selected }: ScreenFrame): (ScreenName | undefined)[] =>
	COLUMNS.map((i) => {
		const part = session.parts[ring.column + i];
		return part && { text: part.name, color: part.color ?? PLAIN, ...(ring.column + i === selected ? { on: true } : {}), ...(part.muted ? { off: true } : {}) };
	});

const marked = (cells: (ScreenCell | undefined)[], { fingers }: ScreenFrame) => cells.map((cell, i) => (cell && fingers.has(i) ? { ...cell, held: true } : cell));

/** The names in sight under the chosen one. */
const NEXT = 2;
const isSwitch = (options: readonly string[]) => options.length === 2 && options[0] === 'Off' && options[1] === 'On';

function cellOf(control: DeviceControl, color: string): ScreenCell {
	const cell = { name: control.label, value: control.text, color };
	if (control.fixed) return cell;
	const { options, value } = control;
	if (options) return isSwitch(options) ? { ...cell, on: value === 1 } : { ...cell, next: options.slice(value + 1, value + 1 + NEXT) };
	const [from, to] = arcOf(control);
	return { ...cell, arc: from <= to ? [from, to] : [to, from] };
}

/** The envelope of an Amp Envelope card, by the times its picture gives to each stage. */
function envelopeCurve(card: RackCard, cards: readonly RackCard[]): number[] {
	const { adsr, scale } = cardEnvelope(card, defaultEnvelope(soundOf(cards)));
	const hold = (scale.attack + scale.decay + scale.release) / 4;
	const [up, down, held] = [adsr.attack, adsr.attack + adsr.decay, scale.attack + scale.decay + hold];
	const all = held + scale.release;
	return Array.from({ length: POINTS }, (_, i) => {
		const at = (i / (POINTS - 1)) * all;
		if (at < up) return at / up;
		if (at < down) return 1 - ((at - up) / adsr.decay) * (1 - adsr.sustain);
		if (at < held) return adsr.sustain;
		return adsr.release > 0 ? Math.max(0, adsr.sustain * (1 - (at - held) / adsr.release)) : 0;
	});
}

/** The part's filters from 20 Hz to 20 kHz, from -36 dB to 18 dB. */
const filterCurve = (spec: FilterSpec): number[] =>
	Array.from({ length: POINTS }, (_, i) => Math.max(0, Math.min(1, (responseDb(spec, unitToFreq(i / (POINTS - 1))) + 36) / 54)));

function curveOf(card: RackCard, rack: { cards: readonly RackCard[]; filter?: FilterSpec }): number[] | undefined {
	if (card.kind === 'adsr') return envelopeCurve(card, rack.cards);
	return rack.filter && ['lpf', 'hpf', 'bpf', 'vowel'].includes(card.kind) ? filterCurve(rack.filter) : undefined;
}

/** A card with the values the hand has it at now, for its curve. */
function handled(card: RackCard, controls: readonly DeviceControl[]): RackCard {
	return {
		...card,
		params: card.params.map((param) => {
			const now = controls.find((c) => c.param === param.name && !c.fixed);
			return now && now.value !== param.value && (param.kind === 'slider' || param.kind === 'literal') ? { ...param, value: now.value } : param;
		}),
	};
}

/** The Drum Rack is named with the pad whose row the encoders turn. */
function pickedName({ devices, picked, drum }: DeviceView): string {
	const title = devices[picked]?.title ?? '';
	const pad = drum?.pads[drum.picked];
	return pad ? `${title}: ${pad.sound}` : title;
}

/** Why a pad has nothing to turn. */
function padHint({ drum, step, controls }: DeviceView): string | undefined {
	const pad = drum?.pads[drum.picked];
	return pad && !step && !controls.length ? `${pad.sound} does not play in this part yet. Put a step for it, or record it` : undefined;
}

export function devicePage(view: DeviceView, rack: { cards: readonly RackCard[]; filter?: FilterSpec }, frame: ScreenFrame): ScreenView {
	const color = view.color ?? PLAIN;
	const first = deviceRow(view);
	const names = view.step ? [] : COLUMNS.map((i): ScreenName | undefined => {
		const device = view.devices[first + i];
		return device && { text: first + i === view.picked ? pickedName(view) : device.title, color, ...(first + i === view.picked ? { on: true } : {}), ...(device.off ? { off: true } : {}) };
	});
	const curve = view.card && view.controls.length <= CURVE_CELLS ? curveOf(handled(view.card, view.controls), rack) : undefined;
	const hint = padHint(view);
	return {
		kind: 'page',
		names,
		...(view.step ? { title: view.part ? `${view.part}: ${view.step}` : view.step } : {}),
		...(hint ? { hint } : {}),
		lower: partNames(frame),
		cells: marked(COLUMNS.map((i) => view.controls[i] && cellOf(view.controls[i], color)), frame),
		...(curve ? { curve: { heights: curve.map((h) => Math.round(h * 1000) / 1000), color } } : {}),
		more: { left: hasMore(view, -1), right: hasMore(view, 1) },
	};
}

/** The parts in the frame and their levels. */
export function levelsPage(frame: ScreenFrame, level: (column: number) => Level): ScreenView {
	const { session, ring } = frame;
	const columns = COLUMNS.map((i) => ring.column + i);
	return {
		kind: 'page',
		names: [],
		lower: partNames(frame),
		cells: marked(columns.map((column): ScreenCell | undefined => {
			const part = session.parts[column];
			if (!part) return undefined;
			const now = level(column);
			if (now.kind === 'none') return { name: 'Gain', value: 'by code', color: part.color ?? PLAIN };
			const { min, max } = rangeOf(now);
			return { name: 'Gain', value: now.value.toFixed(2), color: part.color ?? PLAIN, arc: [0, Math.max(0, Math.min(1, (now.value - min) / (max - min || 1)))] };
		}), frame),
		more: { left: ring.column > 0, right: ring.column + PAGE < session.parts.length },
	};
}
