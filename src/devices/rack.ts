// The Rack of the Devices view (UX-7) and its filter curve (UX-8): the cards of one part, left to right as the sound
// goes through them, with an arrow between. The host reads the cards from the code and writes every change back; this
// page draws them and sends what the hand does. See "Rack" in doc/ARCHITECTURE.md.
//
// A knob on a slider moves the sound at once (`move` on each step, the host sends it the way of a fader). A knob on a
// plain number changes only the code, when the hand lets go (`end`), as one edit. A modulated value shows a badge and
// does not turn. The filter curve (curve.ts) draws over the part's live spectrum, which the engine sends only while the
// curve can be seen.
import type { FromDevices, RackPageState, RackView } from '../shared/devices.ts';
import type { FilterSlope } from '../shared/filterCurve.ts';
import type { RackCard, RackChange, RackParam, RackSection } from '../shared/rack.ts';
import { el } from '../ui/dom.ts';
import { createKnob, type Knob } from '../ui/knob.ts';
import { closeMenu, type MenuEntry, showMenu, showMenuUnder } from '../ui/menu.ts';
import { isScopeCall } from '../shared/scope.ts';
import { FilterCurve } from './curve.ts';
import { generatorCards } from './generator.ts';
import { midiButton } from './midiButton.ts';
import { ScopeView } from './scope.ts';

/** The sections of the Rack, left to right; `notes` holds the generator cards, what the part plays. */
type Section = RackSection | 'notes';
const SECTION_TITLES: Record<Section, string> = { notes: 'Notes', pattern: 'Pattern FX', source: 'Source', audio: 'Audio FX', send: 'Sends', other: 'Other' };
const FILTER_KINDS = new Set(['lowpass', 'highpass', 'bandpass', 'ftype']);
/** A plain number written this long after the last wheel notch: one edit for a burst of notches. */
const WHEEL_PAUSE = 150;

/** Which cards are folded to a slice, by `<part>/<card>`: view state the page keeps, not code. */
export interface CardFolds {
	has(key: string): boolean;
	toggle(key: string): void;
}

interface KnobView {
	card: RackCard;
	param: RackParam;
	control: Knob;
}

function shown(value: number, param: RackParam): string {
	if (param.log || Math.abs(value) >= 100) return Math.round(value).toString();
	if (param.step && param.step >= 1) return Math.round(value).toString();
	return value.toFixed(Math.abs(value) >= 10 ? 1 : 2);
}

export class RackPanel {
	readonly root = el('section', 'panel rack');
	private readonly head = this.root.appendChild(el('header'));
	private readonly body = this.root.appendChild(el('div', 'rack-body'));
	private view?: RackView;
	private folded = false;
	/** Map mode (the C button): a click on a knob maps it to the next CC instead of turning it. */
	private mapping = false;
	private knobs: KnobView[] = [];
	private filterCards: RackCard[] = [];
	private curve?: FilterCurve;
	private scope?: ScopeView;
	/** Right after the Source card: the page puts the firmware panel that this part plays here. */
	private instrument?: HTMLElement;
	private spectrumFrames = 0;
	private spectrumWanted = false;
	private dragging = false;
	private later?: RackView;
	private wheelTimer?: ReturnType<typeof setTimeout>;
	private pending: RackChange[] = [];

	constructor(
		private readonly post: (message: FromDevices) => void,
		private readonly changed: () => void,
		private readonly folds: CardFolds,
	) {
		this.root.hidden = true;
		this.root.title = '';
		this.listenForMap();
		window.addEventListener('pointerup', () => {
			if (!this.dragging) return;
			this.dragging = false;
			if (this.later) {
				const next = this.later;
				this.later = undefined;
				this.set(next);
			}
		});
	}

	shown(): boolean {
		return !this.root.hidden;
	}

	/** New cards from the host. While a knob or a node is held they wait, so the redraw does not pull it from the hand. */
	set(view: RackView | undefined): void {
		if (this.dragging) {
			this.later = view;
			return;
		}
		this.view = view;
		this.root.hidden = !view;
		closeMenu();
		this.draw();
		this.followSpectrum();
		this.changed();
	}

	/** A slider moved somewhere else (a fader, a MIDI knob): its knob here follows. */
	live(slider: number, value: number): void {
		if (this.dragging) return;
		for (const knob of this.knobs) if (knob.param.slider === slider) knob.control.set(value);
		for (const card of this.filterCards) {
			const param = card.params.find((p) => p.slider === slider);
			if (param) this.curve?.moveBand(card, param, value);
		}
	}

	spectrum(bins: number[], wave?: number[]): void {
		this.curve?.setBins(bins);
		this.scope?.setWave(wave ?? []);
		this.spectrumFrames++;
		if (this.spectrumFrames === 1 || this.spectrumFrames % 40 === 0) this.changed();
	}

	/** The page was hidden or shown: the spectrum stops or starts with it. */
	visibility(): void {
		this.followSpectrum();
	}

	state(): RackPageState {
		const curve = this.curve?.state();
		return {
			part: this.view?.name,
			cards: (this.view?.cards ?? []).map((c) => ({ id: c.id, title: c.title, bypassed: c.bypassed, knobs: this.knobs.filter((k) => k.card.id === c.id).length })),
			...(curve ? { curve } : {}),
			spectrumFrames: this.spectrumFrames,
			spectrumNonzero: this.curve?.loudBins ?? 0,
			scopeFrames: this.scope?.frames ?? 0,
		};
	}

	/**
	 * The place for the instrument of this Rack's part when it is of `song` and drawn. A redraw empties it, and
	 * `changed` follows so the page puts its panel back.
	 */
	slot(song: string): HTMLElement | undefined {
		return this.view?.song === song && !this.root.hidden ? this.instrument : undefined;
	}

	private followSpectrum(): void {
		// The scope card is in every Rack, so the frames are wanted whenever the Rack can be seen.
		const want = !!this.view && !this.folded && !this.root.hidden && !document.hidden;
		if (want === this.spectrumWanted) return;
		this.spectrumWanted = want;
		if (!want) this.spectrum([], []);
		this.post({ type: 'rackSpectrum', on: want });
	}

	// ---- drawing ------------------------------------------------------------------------

	private draw(): void {
		const view = this.view;
		this.head.replaceChildren();
		this.body.replaceChildren();
		this.knobs = [];
		this.filterCards = [];
		this.curve?.dispose();
		this.curve = undefined;
		this.scope?.dispose();
		this.scope = undefined;
		this.instrument = undefined;
		if (!view) return;
		if (view.color) this.root.style.setProperty('--track-color', view.color);
		else this.root.style.removeProperty('--track-color');
		this.root.classList.toggle('folded', this.folded);
		this.root.classList.toggle('stale', !!view.stale);
		this.root.classList.toggle('midi-out', !!view.midi?.out);
		this.drawHead(view);
		this.drawCards(view);
	}

	private drawHead(view: RackView): void {
		const fold = this.head.appendChild(el('button', 'fold'));
		fold.title = 'Fold or unfold the Rack';
		fold.addEventListener('click', () => {
			this.folded = !this.folded;
			this.root.classList.toggle('folded', this.folded);
			this.followSpectrum();
			// A firmware panel inside stops or starts drawing with the Rack.
			this.changed();
		});
		this.head.appendChild(midiButton(view.midi, (message) => this.post(message)));
		this.head.appendChild(this.mapButton());
		this.head.appendChild(el('span', 'swatch'));
		this.head.appendChild(el('span', 'rack-tag', 'RACK'));
		const name = this.head.appendChild(el('button', 'name rack-part', view.name || view.song.replace(/\.strudel$/, '')));
		name.title = `${view.label ? `${view.label}: ` : ''}click to show the part in the code. The Rack follows the part clicked in the Faders view or under the cursor.`;
		name.addEventListener('click', () => this.post({ type: 'rackReveal' }));
		this.head.appendChild(el('span', 'where', `${view.song}${view.playing ? '' : ' - stopped: knobs on plain numbers are heard on the next play'}`));
		this.head.appendChild(el('span', 'gap'));
		if (view.stale) this.head.appendChild(el('span', 'note', 'code does not parse, showing the last good state'));
		// Strudel sends a `.midi()` part's notes out and plays no sound for it: its audio effects do nothing.
		if (view.midi?.out) this.head.appendChild(el('span', 'note', 'sent to MIDI: the audio effects make no sound'));
		const add = this.head.appendChild(el('button', 'tool rack-add', '+ Add effect'));
		add.title = 'Append an effect to the part, with its default values';
		add.addEventListener('click', () => this.openAdd(add));
	}

	private mapButton(): HTMLElement {
		const button = el('button', `tool rack-map${this.mapping ? ' on' : ''}`, 'C');
		button.title = this.mapping ? 'Map mode: click a knob, then move a knob of your MIDI controller. Click C or press Escape to end' : 'Map knobs to a MIDI controller';
		button.addEventListener('click', () => this.setMapping(!this.mapping));
		return button;
	}

	private setMapping(on: boolean): void {
		this.mapping = on;
		this.root.classList.toggle('mapping', on);
		this.head.querySelector('.rack-map')?.replaceWith(this.mapButton());
	}

	/** In map mode a press on a knob is taken before the knob sees it. */
	private listenForMap(): void {
		this.body.addEventListener(
			'pointerdown',
			(event) => {
				if (!this.mapping) return;
				const knob = (event.target as HTMLElement).closest<HTMLElement>('.rack-knob[data-param]');
				const card = knob?.closest<HTMLElement>('[data-card]')?.dataset.card;
				if (!knob || !card) return;
				event.preventDefault();
				event.stopPropagation();
				for (const other of this.body.querySelectorAll('.rack-knob.learning')) other.classList.remove('learning');
				knob.classList.add('learning');
				this.post({ type: 'rackMap', card, param: knob.dataset.param! });
			},
			true,
		);
		document.addEventListener('keydown', (event) => event.key === 'Escape' && this.mapping && this.setMapping(false));
	}

	/** The cards by section, an arrow between each, the filter device where the first filter card would stand. */
	private drawCards(view: RackView): void {
		const cards = view.cards.filter((c) => !FILTER_KINDS.has(c.kind));
		this.filterCards = view.cards.filter((c) => FILTER_KINDS.has(c.kind));
		let section: Section | undefined;
		let row: HTMLElement | undefined;
		const place = (node: HTMLElement, at: Section) => {
			const first = !row;
			if (at !== section || !row) {
				section = at;
				const group = this.body.appendChild(el('div', `rack-section ${at}`));
				group.dataset.section = at;
				group.appendChild(el('div', 'rack-label', SECTION_TITLES[at]));
				row = group.appendChild(el('div', 'rack-row'));
			}
			if (!first) row.appendChild(el('span', 'rack-arrow', '\u2192'));
			row.appendChild(node);
			this.foldable(node, `${view.name}/${node.dataset.card ?? node.className}`);
		};
		if (view.generator) {
			const handlers = {
				expand: () => this.post({ type: 'rackExpand' }),
				pad: (sound: string) => this.post({ type: 'rackPad', sound }),
				bank: () => this.post({ type: 'rackBank' }),
				power: () => this.post({ type: 'rackGenerator' }),
			};
			for (const node of generatorCards(view.generator, handlers)) place(node, 'notes');
		}
		// The firmware's panel goes right after the card that names it (`.s("vibefm1:<id>")`), else after the part's root.
		const instrumentCard = cards.find((c) => c.section === 'source' && c.params.some((p) => /fm1:/i.test(p.text ?? ''))) ?? cards.find((c) => c.id === 'source');
		let filterPlaced = !this.filterCards.length;
		for (const card of cards) {
			if (!filterPlaced && ((card.section === 'audio' && card.order > 13) || card.section === 'send' || card.section === 'other')) {
				place(this.filterDevice(view), 'audio');
				filterPlaced = true;
			}
			const node = this.card(card);
			place(node, card.section);
			if (card === instrumentCard) {
				this.instrument = el('div', 'rack-instrument');
				this.instrument.appendChild(el('span', 'rack-arrow', '\u2192'));
				node.after(this.instrument);
			}
		}
		if (!filterPlaced) place(this.filterDevice(view), 'audio');
		// Every Rack ends on a scope: the part's own `_scope()` card, or an Output card when it has none.
		if (!this.scope) place(this.outputCard(), 'other');
	}

	/**
	 * A card folds to a vertical slice with its name, as a device of Live does: by the arrow in its head or a double
	 * click on the head. The fold is kept per part and card.
	 */
	private foldable(node: HTMLElement, key: string): void {
		const head = node.querySelector<HTMLElement>(':scope > .card-head');
		if (!head) return;
		const fold = el('button', 'card-fold');
		fold.title = 'Fold to a slice, or unfold (double-click the title does the same)';
		head.prepend(fold);
		node.classList.toggle('collapsed', this.folds.has(key));
		const toggle = () => {
			this.folds.toggle(key);
			node.classList.toggle('collapsed', this.folds.has(key));
		};
		fold.addEventListener('click', toggle);
		head.addEventListener('dblclick', (event) => {
			if ((event.target as HTMLElement).closest('button:not(.card-fold)')) return;
			toggle();
		});
	}

	private outputCard(): HTMLElement {
		const node = el('div', 'rack-card output');
		node.dataset.card = 'output';
		node.appendChild(el('div', 'card-head')).appendChild(el('span', 'title', 'Output'));
		node.appendChild(this.newScope().root);
		return node;
	}

	private newScope(): ScopeView {
		this.scope = new ScopeView();
		return this.scope;
	}

	private card(card: RackCard): HTMLElement {
		const node = el('div', `rack-card${card.bypassed ? ' bypassed' : ''}`);
		node.dataset.card = card.id;
		const head = node.appendChild(el('div', 'card-head'));
		if (card.bypassable) {
			const power = head.appendChild(el('button', `power${card.bypassed ? '' : ' on'}`));
			power.title = card.bypassed ? 'Bypassed: its calls are in a /* comment */. Click to bring them back' : 'On. Click to bypass: its calls go into a /* comment */';
			power.addEventListener('click', () => this.post({ type: 'rackBypass', card: card.id }));
		}
		head.appendChild(el('span', 'title', card.title));
		if (isScopeCall(card.kind) && !this.scope) {
			node.classList.add('output');
			node.appendChild(this.newScope().root);
			return node;
		}
		const knobs = node.appendChild(el('div', 'card-knobs'));
		for (const param of card.params) knobs.appendChild(this.knob(card, param));
		if (!card.params.length) knobs.appendChild(el('span', 'card-note', card.section === 'other' ? 'no knobs' : 'no value'));
		if (card.section === 'pattern') this.reorderable(node, card);
		node.title = card.calls.length ? '' : card.title;
		return node;
	}

	/** A pattern FX card is dragged onto another: the order of the calls in the code changes. */
	private reorderable(node: HTMLElement, card: RackCard): void {
		node.draggable = true;
		node.classList.add('movable');
		node.addEventListener('dragstart', (event) => {
			event.dataTransfer?.setData('application/x-strdltn-rack', card.id);
			node.classList.add('lifted');
		});
		node.addEventListener('dragend', () => node.classList.remove('lifted'));
		node.addEventListener('dragover', (event) => {
			if (!event.dataTransfer?.types.includes('application/x-strdltn-rack')) return;
			event.preventDefault();
			node.classList.add('drop-ok');
		});
		node.addEventListener('dragleave', () => node.classList.remove('drop-ok'));
		node.addEventListener('drop', (event) => {
			node.classList.remove('drop-ok');
			const moved = event.dataTransfer?.getData('application/x-strdltn-rack');
			if (!moved || moved === card.id || !this.view) return;
			event.preventDefault();
			const order = this.view.cards.filter((c) => c.section === 'pattern').map((c) => c.id);
			const from = order.indexOf(moved);
			const to = order.indexOf(card.id);
			if (from < 0 || to < 0) return;
			order.splice(from, 1);
			order.splice(to, 0, moved);
			this.post({ type: 'rackOrder', order });
		});
	}

	private knob(card: RackCard, param: RackParam): HTMLElement {
		if (param.kind === 'text') {
			const cell = el('div', `knob-cell rack-knob ${param.kind}`);
			cell.dataset.param = param.name;
			cell.appendChild(el('span', 'rack-text', param.text ?? ''));
			cell.appendChild(el('span', 'pname', param.label));
			cell.title = `${param.call ?? param.name}(${param.text ?? ''}): edit it in the code`;
			return cell;
		}
		const call = `.${param.call ?? param.name}()`;
		const enabled = param.kind !== 'modulated' && !card.bypassed;
		const send = (value: number, phase: 'move' | 'end') => this.post({ type: 'rackKnob', changes: [{ card: card.id, param: param.name, value }], phase });
		const control = createKnob({
			label: param.label,
			className: `rack-knob ${param.kind}`,
			title:
				param.kind === 'modulated'
					? `${call} follows ${param.text}: a pattern or a signal, so the knob does not change it. Edit it in the code`
					: card.bypassed
						? `${card.title} is bypassed. Turn it on to change ${param.label}`
						: param.kind === 'slider'
							? `${param.label}: a slider, so it moves the sound at once. Drag up or down, Shift for fine, double-click for ${param.def}`
							: param.kind === 'missing'
								? `${param.label}: not in the code yet. Turn it and ${call} is written when you let go. Right-click to pin it as a slider`
								: `${param.label}: a plain number, written when you let go (the song plays it on its next evaluation). Right-click to pin it as a slider`,
			min: param.min,
			max: param.max,
			...(param.log ? { log: true } : {}),
			...(param.step ? { step: param.step } : {}),
			value: param.value ?? param.def,
			def: param.def,
			size: 42,
			enabled,
			format: (value) => (param.kind === 'modulated' ? '~ modulated' : shown(value, param)),
			onInput: (value) => {
				if (param.kind === 'slider') send(value, 'move');
				// A plain number is written on release, but the curve follows the hand now.
				this.curve?.moveBand(card, param, value);
			},
			onChange: (value) => send(value, 'end'),
			onHold: (held) => {
				if (held) this.dragging = true;
			},
			onMenu: (event) =>
				showMenu(event.clientX, event.clientY, [
					...(param.kind !== 'slider' ? [{ label: 'Pin as slider', run: () => this.post({ type: 'rackPin', card: card.id, param: param.name }) }] : []),
					{
						label: `Reset to default (${param.def})`,
						run: () => {
							control.set(param.def);
							send(param.def, 'end');
						},
					},
				]),
		});
		control.root.dataset.param = param.name;
		this.knobs.push({ card, param, control });
		return control.root;
	}

	/** Wheel notches: one write after the last of a burst. */
	private wheel(change: RackChange): void {
		this.pending = [...this.pending.filter((c) => c.card !== change.card || c.param !== change.param), change];
		clearTimeout(this.wheelTimer);
		this.wheelTimer = setTimeout(() => {
			const changes = this.pending;
			this.pending = [];
			if (changes.length) this.post({ type: 'rackKnob', changes, phase: 'end' });
		}, WHEEL_PAUSE);
	}

	// ---- the filter device ----------------------------------------------------------------

	private filterDevice(view: RackView): HTMLElement {
		const node = el('div', 'rack-card filter-device');
		node.dataset.card = 'filter';
		const head = node.appendChild(el('div', 'card-head'));
		head.appendChild(el('span', 'title', 'Filter'));
		const slope = view.filter?.slope ?? '12db';
		const pills = head.appendChild(el('span', 'slope-pills'));
		for (const [value, label] of [['12db', '12dB'], ['24db', '24dB'], ['ladder', 'Ladder']] as [FilterSlope, string][]) {
			const pill = pills.appendChild(el('button', `pg-pill${slope === value ? ' on' : ''}`, label));
			pill.title = value === 'ladder' ? ".ftype('ladder'): superdough's ladder worklet. The curve of a ladder is an approximation" : `.ftype('${value}')`;
			pill.addEventListener('click', () => this.post({ type: 'rackSlope', slope: value }));
		}
		// The knobs on the left, the curve on the right, as an EQ Eight of Live.
		const body = node.appendChild(el('div', 'filter-body'));
		const knobs = body.appendChild(el('div', 'filter-bands'));
		for (const card of this.filterCards) {
			if (card.kind === 'ftype' && !card.bypassed) continue;
			knobs.appendChild(this.card(card)).classList.add('band', card.kind);
		}
		const spec = view.filter && { ...view.filter, bands: view.filter.bands.map((b) => ({ ...b })) };
		this.curve = new FilterCurve(this.filterCards, spec, {
			post: (message) => this.post(message),
			hold: () => (this.dragging = true),
			wheel: (change) => this.wheel(change),
		});
		body.appendChild(this.curve.root);
		return node;
	}

	// ---- menus -------------------------------------------------------------------------

	private openAdd(anchor: HTMLElement): void {
		const view = this.view;
		if (!view) return;
		const entries: MenuEntry[] = [];
		let section: RackSection | undefined;
		for (const item of view.addable) {
			if (item.section !== section) {
				section = item.section;
				entries.push({ heading: SECTION_TITLES[section] });
			}
			entries.push({ label: item.title, run: () => this.post({ type: 'rackAdd', kind: item.kind }) });
		}
		showMenuUnder(anchor.getBoundingClientRect(), entries, 'end');
	}
}
