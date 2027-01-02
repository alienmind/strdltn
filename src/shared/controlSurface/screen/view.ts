// What the screen of a Push shows, as data: eight names under the buttons above the screen, and eight controls over the
// encoders' order, each with its name, its arc and its value. For a part's devices as Push shows a device of Live, for
// the Faders view the parts in the frame and their levels.
import { cardEnvelope, defaultEnvelope, soundOf } from '../../rack/envelopeCard.ts';
import { responseDb, unitToFreq, type FilterSpec } from '../../filterCurve.ts';
import type { RackCard } from '../../rack/types.ts';
import { arcOf, type DeviceControl, deviceRow, type DeviceView, PAGE } from '../deviceControls.ts';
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
}

export interface ScreenPage {
	names: (ScreenName | undefined)[];
	cells: (ScreenCell | undefined)[];
	/** The curve of the device, 0 to 1 from the left, right of the controls when they leave room. */
	curve?: { heights: number[]; color: string };
	/** More controls or devices to the left and to the right, by the Page buttons. */
	more?: { left: boolean; right: boolean };
}

export type ScreenView = { kind: 'logo' } | { kind: 'text'; title: string; line: string } | ({ kind: 'page' } & ScreenPage);

/** A part without a color of its own. */
const PLAIN = '#8a93a6';
const POINTS = 96;
/** The most controls that leave room for the curve beside them. */
export const CURVE_CELLS = 5;

function cellOf(control: DeviceControl, color: string): ScreenCell {
	const [from, to] = arcOf(control);
	return { name: control.label, value: control.text, color, ...(control.fixed ? {} : { arc: from <= to ? [from, to] : [to, from] }) };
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

export function devicePage(view: DeviceView, rack: { cards: readonly RackCard[]; filter?: FilterSpec }): ScreenView {
	const color = view.color ?? PLAIN;
	const first = deviceRow(view);
	const names = Array.from({ length: PAGE }, (_, i): ScreenName | undefined => {
		const device = view.devices[first + i];
		return device && { text: device.title, color, ...(first + i === view.picked ? { on: true } : {}), ...(device.off ? { off: true } : {}) };
	});
	const curve = view.card && view.controls.length <= CURVE_CELLS ? curveOf(handled(view.card, view.controls), rack) : undefined;
	return {
		kind: 'page',
		names,
		cells: Array.from({ length: PAGE }, (_, i) => view.controls[i] && cellOf(view.controls[i], color)),
		...(curve ? { curve: { heights: curve.map((h) => Math.round(h * 1000) / 1000), color } } : {}),
		more: { left: view.page > 0 || view.picked > 0, right: view.page < view.pages - 1 || view.picked < view.devices.length - 1 },
	};
}

/** The parts in the frame and their levels. */
export function levelsPage(session: Pick<SurfaceSession, 'parts'>, ring: Pick<Ring, 'column'>, level: (column: number) => Level): ScreenView {
	const columns = Array.from({ length: PAGE }, (_, i) => ring.column + i);
	return {
		kind: 'page',
		names: columns.map((column) => {
			const part = session.parts[column];
			return part && { text: part.name, color: part.color ?? PLAIN, on: true, ...(part.muted ? { off: true } : {}) };
		}),
		cells: columns.map((column) => {
			const part = session.parts[column];
			if (!part) return undefined;
			const now = level(column);
			if (now.kind === 'none') return { name: 'Gain', value: 'by code', color: part.color ?? PLAIN };
			const { min, max } = rangeOf(now);
			return { name: 'Gain', value: now.value.toFixed(2), color: part.color ?? PLAIN, arc: [0, Math.max(0, Math.min(1, (now.value - min) / (max - min || 1)))] };
		}),
		more: { left: ring.column > 0, right: ring.column + PAGE < session.parts.length },
	};
}
