// One drawing of a Rack: what its components registered (spectrum, moves, reports, disposal) and the knobs it made.
// A redraw throws the drawing away and makes a new one, so nothing of an old card stays listening.
import type { FromDevices, LensCards, RackPageState, RackView } from '../../shared/devices.ts';
import type { PartHit } from '../../shared/rack/hits.ts';
import type { RackCard, RackChange, RackParam } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import type { Knob } from '../../ui/knob.ts';
import { genericCard, type GenericHost } from './generic.ts';
import type { SongPlace } from '../songPlace.ts';
import { Motion, type Move } from './motion.ts';
import { type LensView, songCps, type RackContext } from './types.ts';

export interface DrawingHost {
	post(message: FromDevices): void;
	hold(): void;
	wheel(change: RackChange): void;
}

type Moved = (card: RackCard, param: RackParam, value: number) => void;

export class RackDrawing implements RackContext, GenericHost {
	readonly view: RackView;
	readonly knobs: { card: RackCard; param: RackParam; control: Knob }[] = [];
	readonly motion: Motion;
	private readonly lenses: { card: string; fn: (view: LensView) => void }[] = [];
	private lensCards: LensCards = {};
	private lensWaiting = true;
	/** The place of the part's firmware panel, once the Rack has put it (`placeInstrument`). */
	instrument?: HTMLElement;
	/** The card the place goes after, as a component asked. */
	private instrumentNode?: HTMLElement;
	private readonly host: DrawingHost;
	private readonly moves: Moved[] = [];
	/** Where each signal is: a picture made after its knob starts from there. */
	private readonly signals = new Map<RackParam, { card: RackCard; value: number }>();
	private readonly spectra: ((bins: number[], wave: number[]) => void)[] = [];
	private readonly hitters: ((hit: PartHit) => void)[] = [];
	private readonly disposals: (() => void)[] = [];
	private readonly reports: (() => Partial<RackPageState>)[] = [];

	constructor(view: RackView, host: DrawingHost, place: SongPlace) {
		this.view = view;
		this.motion = new Motion(songCps(view), place, view.playing);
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
		for (const [param, { card, value }] of this.signals) fn(card, param, value);
	}

	onSpectrum(fn: (bins: number[], wave: number[]) => void): void {
		this.spectra.push(fn);
	}

	onHit(fn: (hit: PartHit) => void): void {
		this.hitters.push(fn);
	}

	/** The part's notes, sent ahead: each reaches the components when it is heard. */
	hits(hits: PartHit[]): void {
		if (!this.hitters.length) return;
		for (const hit of hits) setTimeout(() => this.hitters.forEach((fn) => fn(hit)), hit.wait);
	}

	onLens(card: string, fn: (view: LensView) => void): void {
		this.lenses.push({ card, fn });
		fn(this.lensOf(card));
	}

	private lensOf(card: string): LensView {
		const data = this.lensCards[card];
		return { waiting: this.lensWaiting, ...(data ? { data } : {}) };
	}

	/** What the engine says of the calls of this part. */
	lens(cards: LensCards, waiting: boolean): void {
		this.lensCards = cards;
		this.lensWaiting = waiting;
		for (const { card, fn } of this.lenses) fn(this.lensOf(card));
	}

	onMotion(node: Element, move: Move): void {
		this.motion.add(node, move);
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
		if (param.kind === 'modulated') this.signals.set(param, { card, value });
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
		const lens = Object.fromEntries(this.lenses.flatMap(({ card }) => (this.lensCards[card] ? [[card, this.lensCards[card].after.length]] : [])));
		return Object.assign({ lens }, ...this.reports.map((fn) => fn()));
	}

	dispose(): void {
		this.motion.dispose();
		this.hitters.length = 0;
		for (const fn of this.disposals) fn();
	}
}
