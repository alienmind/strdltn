// One drawing of a Rack: what its components registered (spectrum, moves, reports, disposal) and the knobs it made.
// A redraw throws the drawing away and makes a new one, so nothing of an old card stays listening.
import type { FromDevices, RackPageState, RackView } from '../../shared/devices.ts';
import type { RackCard, RackChange, RackParam } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import type { Knob } from '../../ui/knob.ts';
import { genericCard, type GenericHost } from './generic.ts';
import { SignalDots } from './sine.ts';
import { songCps, type RackContext } from './types.ts';

export interface DrawingHost {
	post(message: FromDevices): void;
	hold(): void;
	wheel(change: RackChange): void;
}

type Moved = (card: RackCard, param: RackParam, value: number) => void;

export class RackDrawing implements RackContext, GenericHost {
	readonly view: RackView;
	readonly knobs: { card: RackCard; param: RackParam; control: Knob }[] = [];
	readonly dots: SignalDots;
	/** The place of the part's firmware panel, once the Rack has put it (`placeInstrument`). */
	instrument?: HTMLElement;
	/** The card the place goes after, as a component asked. */
	private instrumentNode?: HTMLElement;
	private readonly host: DrawingHost;
	private readonly moves: Moved[] = [];
	private readonly spectra: ((bins: number[], wave: number[]) => void)[] = [];
	private readonly disposals: (() => void)[] = [];
	private readonly reports: (() => Partial<RackPageState>)[] = [];

	constructor(view: RackView, host: DrawingHost) {
		this.view = view;
		this.dots = new SignalDots(songCps(view));
		this.host = host;
	}

	post(message: FromDevices): void {
		this.host.post(message);
	}

	card(card: RackCard): HTMLElement {
		return genericCard(card, this);
	}

	onMove(fn: Moved): void {
		this.moves.push(fn);
	}

	onSpectrum(fn: (bins: number[], wave: number[]) => void): void {
		this.spectra.push(fn);
	}

	onDispose(fn: () => void): void {
		this.disposals.push(fn);
	}

	onReport(fn: () => Partial<RackPageState>): void {
		this.reports.push(fn);
	}

	hold(): void {
		this.host.hold();
	}

	wheel(change: RackChange): void {
		this.host.wheel(change);
	}

	instrumentAfter(node: HTMLElement): void {
		this.instrumentNode ??= node;
	}

	/** Puts the place of the firmware panel after the card a component named, else after `fallback` (the part's root card). */
	placeInstrument(fallback: HTMLElement | undefined): void {
		const after = this.instrumentNode ?? fallback;
		if (!after?.parentElement) return;
		this.instrument = el('div', 'rack-instrument');
		this.instrument.appendChild(el('span', 'rack-arrow', '\u2192'));
		after.after(this.instrument);
	}

	moved(card: RackCard, param: RackParam, value: number): void {
		for (const fn of this.moves) fn(card, param, value);
	}

	knobAdded(card: RackCard, param: RackParam, control: Knob): void {
		this.knobs.push({ card, param, control });
	}

	/** A slider moved somewhere else (a fader, a MIDI knob): its knobs here follow, and whatever drew from them. */
	live(slider: number, value: number): void {
		for (const knob of this.knobs) {
			if (knob.param.slider !== slider) continue;
			knob.control.set(value);
			this.moved(knob.card, knob.param, value);
		}
	}

	spectrum(bins: number[], wave: number[]): void {
		for (const fn of this.spectra) fn(bins, wave);
	}

	report(): Partial<RackPageState> {
		return Object.assign({}, ...this.reports.map((fn) => fn()));
	}

	dispose(): void {
		this.dots.dispose();
		for (const fn of this.disposals) fn();
	}
}
