// The Rack of the Devices view: the cards of one part, left to right as the sound goes through them, with an
// arrow between. The host reads the cards from the code and writes every change back; this page lays them out and
// sends what the hand does. Each card is drawn by the component that claims its kind (components/, one file per
// method: the Filter device of `lpf`, the scope of `_scope`...), else as a generic card (components/generic.ts).
// See "Rack" in doc/ARCHITECTURE.md.
import { nearAmber } from '../shared/colors.ts';
import type { FromDevices, LensCards, RackPageState, RackView } from '../shared/devices.ts';
import { addGroups } from '../shared/rack/addPlaces.ts';
import { melodyClaims } from '../shared/rack/calls.ts';
import type { PartHit } from '../shared/rack/hits.ts';
import type { ChainPiece } from '../shared/rack/summary.ts';
import { sameRackView } from '../shared/rack/sameView.ts';
import type { RackChange, RackSection } from '../shared/rack/types.ts';
import { isScopeCall } from '../shared/scope.ts';
import { el } from '../ui/dom.ts';
import { liveArmButtons } from '../ui/liveArm.ts';
import { closeMenu, type MenuEntry, showMenuUnder } from '../ui/menu.ts';
import { Sight } from '../ui/sight.ts';
import { dragCards } from './cardOrder.ts';
import { changes, closeBodyButton, shareButton } from './bodyHead.ts';
import { chainRow } from './chainRow.ts';
import { outputCard } from './components/_scope.ts';
import { RackDrawing } from './components/context.ts';
import { DeviceSizes } from './sizes.ts';
import { ModMap } from './modMap.ts';
import type { SongPlace } from './songPlace.ts';
import { COMPONENTS, componentOf } from './components/index.ts';

/** The sections of the Rack, left to right; `notes` holds the generator cards, what the part plays. */
type Section = RackSection | 'notes';
const SECTION_TITLES: Record<Section, string> = { notes: 'Notes', pattern: 'Pattern FX', source: 'Source', audio: 'Audio FX', send: 'Sends', other: 'Other' };
/** How long the device picked in a folded Rack's row stays marked after the Rack opens. */
const FOUND_MS = 2500;
/** A plain number written this long after the last wheel notch: one edit for a burst of notches. */
const WHEEL_PAUSE = 150;

/** Which cards are folded to a slice and which Racks to a row, by `<part>/<card>`: view state the page keeps, not code. */
export interface CardFolds {
	has(key: string): boolean;
	toggle(key: string): void;
}

/** What scrolls `node` sideways: the Rack's own row of cards, or the column of Racks when several are stacked. */
function sideScroller(node: HTMLElement): HTMLElement | undefined {
	for (let box = node.parentElement; box; box = box.parentElement) {
		if (box.scrollWidth > box.clientWidth && /auto|scroll/.test(getComputedStyle(box).overflowX)) return box;
	}
	return undefined;
}

export class RackPanel {
	readonly root = el('section', 'panel rack');
	private readonly head = this.root.appendChild(el('header'));
	/** The button of "Make a shared device", where its form opens. */
	shareAnchor: HTMLElement = this.head;
	/** The M and S of the part, one over the other at the Rack's left, then the cards. */
	private readonly main = this.root.appendChild(el('div', 'rack-main'));
	private readonly ms = this.main.appendChild(el('div', 'rack-ms'));
	private readonly body = this.main.appendChild(el('div', 'rack-body'));
	private view?: RackView;
	private folded = false;
	/** MIDI map mode (MAP in Music Controls): a click on a knob maps it to the next CC instead of turning it. */
	private mapping = false;
	private padsPlayed = false;
	private drawing?: RackDrawing;
	/** The part that was drawn last. */
	private drawnPart?: string;
	/** What the calls of the part did, as the engine said last: a redraw shows it again. */
	private lensKnown: { cards: LensCards; waiting: boolean } = { cards: {}, waiting: true };
	private readonly modMap = new ModMap(this.root, () => this.view, (message) => this.post(message));
	private spectrumFrames = 0;
	private spectrumWanted = false;
	/** Whether the Rack is in the view's sight, not scrolled away in the column: only then are its spectrum and wave asked for. */
	private readonly sizes = new DeviceSizes(this.body);
	private readonly sight = new Sight(() => this.followSpectrum());
	private dragging = false;
	private later?: RackView;
	private wheelTimer?: ReturnType<typeof setTimeout>;
	private pending: RackChange[] = [];
	/** The cards drawn that fold, by their fold key: Expand all and Collapse all go through them. */
	private cardFolds: { key: string; node: HTMLElement }[] = [];

	constructor(
		private readonly post: (message: FromDevices) => void,
		private readonly changed: () => void,
		private readonly folds: CardFolds,
		private readonly place: SongPlace,
	) {
		this.root.hidden = true;
		this.root.title = '';
		this.sight.watch(this.root);
		this.listenForMap();
		this.listenForTouch();
		dragCards(this.root, { view: () => this.view, hold: () => (this.dragging = true), post: (message) => this.post(message) });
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

	/** The Rack leaves the page: nothing of it keeps watching or drawing. */
	dispose(): void {
		this.dragging = false;
		this.set(undefined);
		this.sight.disconnect();
		this.sizes.dispose();
		this.root.remove();
	}

	/** New cards from the host. While a knob or a node is held they wait, so the redraw does not pull it from the hand. */
	set(view: RackView | undefined): void {
		if (this.dragging) {
			this.later = view;
			return;
		}
		// The same cards again (the host's poll, an edit in another part): the drawing stays, with its knobs and loops.
		this.root.classList.toggle('tapped', !!view?.tapped);
		const same = !!view && !!this.view && sameRackView(this.view, view);
		this.view = view;
		if (same) return;
		this.folded = !!view && this.folds.has(this.foldKey(view));
		this.root.hidden = !view;
		closeMenu();
		this.draw();
		this.followSpectrum();
		this.changed();
	}

	/** A slider moved somewhere else (a fader, a MIDI knob): its knob here follows. */
	live(slider: number, value: number): void {
		if (!this.dragging) this.drawing?.live(slider, value);
	}

	lens(cards: LensCards, waiting: boolean): void {
		this.lensKnown = { cards, waiting };
		this.drawing?.lens(cards, waiting);
		this.changed();
	}

	spectrum(bins: number[], wave?: number[]): void {
		this.drawing?.spectrum(bins, wave ?? []);
		this.spectrumFrames++;
		if (this.spectrumFrames === 1 || this.spectrumFrames % 40 === 0) this.changed();
	}

	hits(hits: PartHit[]): void {
		this.drawing?.hits(hits);
	}

	/** The animations were switched on or off: the drawing starts again, still or moving. */
	animate(): void {
		if (this.view) this.draw();
		this.followSpectrum();
	}

	/** The page was hidden or shown: the spectrum stops or starts with it. */
	visibility(): void {
		this.followSpectrum();
	}

	state(): RackPageState {
		const report = this.drawing?.report() ?? {};
		const knobs = this.drawing?.knobs ?? [];
		return {
			part: this.view?.name,
			cards: (this.view?.cards ?? []).map((c) => ({ id: c.id, title: c.title, bypassed: c.bypassed, knobs: knobs.filter((k) => k.card.id === c.id).length })),
			...(report.curve ? { curve: report.curve } : {}),
			spectrumFrames: this.spectrumFrames,
			spectrumNonzero: report.spectrumNonzero ?? 0,
			scopeFrames: report.scopeFrames ?? 0,
			...(report.lens ? { lens: report.lens } : {}),
		};
	}

	/**
	 * The place for the instrument of this Rack's part when it is of `song` and drawn. A redraw empties it, and
	 * `changed` follows so the page puts its panel back.
	 */
	slot(song: string): HTMLElement | undefined {
		return this.view?.song === song && !this.root.hidden ? this.drawing?.instrument : undefined;
	}

	private followSpectrum(): void {
		// The scope card is in every Rack, so the frames are wanted whenever the Rack can be seen.
		const want = this.place.animated && !!this.view && !this.view.body && !this.folded && !this.root.hidden && !document.hidden && this.sight.has(this.root);
		if (want === this.spectrumWanted) return;
		this.spectrumWanted = want;
		if (!want) this.spectrum([], []);
		this.post({ type: 'rackSpectrum', on: want });
	}

	// ---- drawing ------------------------------------------------------------------------

	private draw(): void {
		const view = this.view;
		const left = view && this.drawnPart === this.foldKey(view) ? this.body.scrollLeft : 0;
		this.drawnPart = view && this.foldKey(view);
		this.modMap.stop();
		this.head.replaceChildren();
		this.ms.replaceChildren();
		this.body.replaceChildren();
		this.drawing?.dispose();
		this.drawing = undefined;
		this.cardFolds = [];
		if (!view) return;
		this.drawing = new RackDrawing(view, {
			post: (message) => this.post(message),
			hold: () => (this.dragging = true),
			wheel: (change) => this.wheel(change),
		}, this.place);
		this.drawing.lens(this.lensKnown.cards, this.lensKnown.waiting);
		if (view.color) this.root.style.setProperty('--track-color', view.color);
		else this.root.style.removeProperty('--track-color');
		// What a pattern or a hand changes is marked in amber, or in cyan where the part itself is close to amber.
		if (view.color && nearAmber(view.color)) this.root.style.setProperty('--device-mark', 'var(--strdltn-mark-cold)');
		else this.root.style.removeProperty('--device-mark');
		this.root.classList.toggle('folded', this.folded);
		this.root.classList.toggle('stale', !!view.stale);
		this.root.classList.toggle('midi-out', !!view.midi?.out);
		this.root.classList.toggle('of-function', !!view.body);
		this.drawHead(view, this.drawing);
		// Folded, a Rack is its head and chain row: no card is built, so nothing of it draws, listens or asks for frames.
		if (this.folded) return;
		this.drawCards(view, this.drawing);
		this.sizes.fit();
		this.drawCcBadges(view);
		if (!view.body) this.drawMuteSolo(view);
		this.keepPlace(left);
	}

	/** The cards stay where they were under a finger. Once more in the next frame: some get their width only when they are laid out. */
	private keepPlace(left: number): void {
		if (!left) return;
		this.body.scrollLeft = left;
		requestAnimationFrame(() => (this.body.scrollLeft = left));
	}

	/** M over S, then L and A (src/ui/liveArm.ts), as the Faders view has them: a click writes the part's label or `.midiin`, or arms it. */
	private drawMuteSolo(view: RackView): void {
		const button = (text: string, which: 'mute' | 'solo', on: boolean, title: string) => {
			const node = el('button', `head-btn ms-${which}${on ? ' on' : ''}`, text);
			node.title = title;
			node.addEventListener('click', () => this.post({ type: 'rackToggle', button: which }));
			return node;
		};
		this.ms.replaceChildren(
			button('M', 'mute', !!view.muted, view.muted ? 'Muted: the label starts with _. Click to hear the part again' : 'Mute: writes _ in front of the label'),
			button('S', 'solo', !!view.solo, view.solo ? 'Soloed: the label starts with S. Click to hear every part again' : 'Solo: writes S in front of the label'),
			...liveArmButtons('head-btn', view.midi?.in !== undefined, view.armed, (which) => this.post({ type: which === 'live' ? 'rackLive' : 'rackArm' })),
		);
	}

	/** In map mode a knob on a slider mapped to a MIDI knob (`.knob(cc)`) shows its CC. */
	private drawCcBadges(view: RackView): void {
		const ccs = view.ccs ?? {};
		for (const knob of this.body.querySelectorAll<HTMLElement>('.rack-knob[data-param]')) {
			const card = view.cards.find((c) => c.id === knob.closest<HTMLElement>('[data-card]')?.dataset.card);
			const slider = card?.params.find((p) => p.name === knob.dataset.param)?.slider;
			const cc = slider === undefined ? undefined : ccs[slider];
			if (cc !== undefined) knob.appendChild(el('span', 'cc-badge', `CC ${cc}`)).title = `Mapped to the knob on CC ${cc} of your MIDI controller`;
		}
	}

	private drawHead(view: RackView, drawing: RackDrawing): void {
		const fold = this.head.appendChild(el('button', 'fold'));
		fold.title = 'Fold the Rack to one row with its code, or unfold it';
		fold.addEventListener('click', () => this.setFolded(view, !this.folded));
		this.head.appendChild(el('span', 'swatch'));
		this.head.appendChild(el('span', 'rack-tag', view.body ? 'SHARED' : 'RACK'));
		this.head.appendChild(el('span', 'rack-sep', '|'));
		const name = this.head.appendChild(el('button', 'name rack-part', view.name || view.song.replace(/\.strudel$/, '')));
		name.title = view.body ? 'Click to show the function in the code' : `${view.name}${view.label ? ` (${view.label})` : ''}: click to show the part in the code. The Rack follows the part clicked in the Faders view or under the cursor.`;
		name.addEventListener('click', () => this.post({ type: 'rackReveal' }));
		this.head.appendChild(chainRow(view.pieces, (piece) => this.openOn(view, piece)));
		this.head.appendChild(el('span', 'rack-sep', '|'));
		this.head.appendChild(el('span', 'where', view.body ? changes(view.body.users) : `${view.song}${view.playing ? '' : ' - stopped: knobs on plain numbers are heard on the next play'}`));
		this.head.appendChild(el('span', 'gap'));
		if (view.stale) this.head.appendChild(el('span', 'note', 'code does not parse, showing the last good state'));
		// Strudel sends a `.midi()` part's notes out and plays no sound for it: its audio effects do nothing.
		if (view.midi?.out) this.head.appendChild(el('span', 'note', 'sent to MIDI: the audio effects make no sound'));
		if (!view.body) for (const component of COMPONENTS) if (component.head) this.head.appendChild(component.head(drawing));
		const expand = this.head.appendChild(el('button', 'head-btn rack-expand', '⊞'));
		expand.title = 'Expand all: unfold every card of this Rack';
		expand.addEventListener('click', () => this.foldAllCards(view, false));
		const collapse = this.head.appendChild(el('button', 'head-btn rack-collapse', '⊟'));
		collapse.title = 'Collapse all: fold every card of this Rack to a slice';
		collapse.addEventListener('click', () => this.foldAllCards(view, true));
		if (!view.body) this.shareAnchor = this.head.appendChild(shareButton((message) => this.post(message)));
		const add = this.head.appendChild(el('button', 'head-btn rack-add', '+'));
		add.title = `Add an effect to the end of the ${view.body ? 'function' : 'part'}, with its default values`;
		add.addEventListener('click', () => this.openAdd(add));
		if (view.body) this.head.appendChild(closeBodyButton(view.body.name, (message) => this.post(message)));
	}

	private foldKey(view: RackView): string {
		return `${view.name}/rack`;
	}

	private setFolded(view: RackView, folded: boolean): void {
		if (folded !== this.folds.has(this.foldKey(view))) this.folds.toggle(this.foldKey(view));
		const was = this.folded;
		this.folded = folded;
		this.root.classList.toggle('folded', folded);
		if (was !== folded) this.draw();
		this.followSpectrum();
		// A firmware panel inside stops or starts drawing with the Rack.
		this.changed();
	}

	/** Expand all or Collapse all of the head: every card of this Rack unfolded or folded (Expand also opens a folded Rack). */
	private foldAllCards(view: RackView, folded: boolean): void {
		if (!folded && this.folded) this.setFolded(view, false);
		for (const { key, node } of this.cardFolds) {
			if (this.folds.has(key) !== folded) this.folds.toggle(key);
			node.classList.toggle('collapsed', folded);
		}
		this.changed();
	}

	/** A piece of the folded row was clicked: the Rack opens and the card that holds the piece is marked for a moment. */
	private openOn(view: RackView, piece: ChainPiece): void {
		this.setFolded(view, false);
		const node = this.cardNode(view, piece);
		if (!node) return;
		// Sideways only: scrollIntoView would also scroll the column of Racks and push this Rack's head out of sight.
		const box = sideScroller(node);
		if (box) box.scrollLeft += node.getBoundingClientRect().left - box.getBoundingClientRect().left - 60;
		node.classList.add('found');
		setTimeout(() => node.classList.remove('found'), FOUND_MS);
	}

	/** The card drawn for a piece: its own, or the device that stands for it (Sequence, Drum Rack, Filter, Notes). */
	private cardNode(view: RackView, piece: ChainPiece): HTMLElement | undefined {
		const find = (id: string) => this.body.querySelector<HTMLElement>(`[data-card="${id}"]`) ?? undefined;
		if (view.drums?.claims.includes(piece.card)) return find(piece.name === 'bank' ? 'drum-rack' : 'sequence');
		return find(piece.card) ?? (piece.card === 'source' ? find('notes') : undefined);
	}

	setMapping(on: boolean): void {
		this.mapping = on;
		this.root.classList.toggle('mapping', on);
		if (!on) for (const node of this.body.querySelectorAll('.rack-knob.learning, .pad.learning')) node.classList.remove('learning');
	}

	/** The pads of a control surface play this Rack's Drum Rack: its card says so, and its title ends it. */
	setPads(on: boolean): void {
		this.padsPlayed = on;
		this.root.classList.toggle('pads-played', on);
	}

	/** A control surface goes to the card a hand is on. A click on the title of the Drum Rack gives it the pads. */
	private listenForTouch(): void {
		const cardOf = (event: Event) => (event.target as Element).closest<HTMLElement>('[data-card]')?.dataset.card;
		this.root.addEventListener('pointerdown', (event) => {
			const card = cardOf(event);
			this.post({ type: 'rackTouch', ...(card ? { card } : {}) });
		}, true);
		this.body.addEventListener('click', (event) => {
			if (cardOf(event) === 'drum-rack' && (event.target as Element).closest('.card-head > .title')) this.post({ type: 'rackPads', on: !this.padsPlayed });
		});
	}

	/**
	 * In map mode a press on a knob is taken before the knob sees it, and a pad of the Drum Rack waits for a note on
	 * (the host writes `// @pads`) instead of playing.
	 */
	private listenForMap(): void {
		this.body.addEventListener(
			'pointerdown',
			(event) => {
				if (!this.mapping) return;
				const pad = (event.target as HTMLElement).closest<HTMLElement>('.pad[data-sound]');
				if (pad) return this.learnPad(event, pad);
				const knob = (event.target as HTMLElement).closest<HTMLElement>('.rack-knob[data-param]');
				const card = knob?.closest<HTMLElement>('[data-card]')?.dataset.card;
				if (!knob || !card) return;
				event.preventDefault();
				event.stopPropagation();
				for (const other of this.body.querySelectorAll('.rack-knob.learning, .pad.learning')) other.classList.remove('learning');
				knob.classList.add('learning');
				this.post({ type: 'rackMap', card, param: knob.dataset.param! });
			},
			true,
		);
		// The click that follows the press does not play the pad either.
		this.body.addEventListener(
			'click',
			(event) => {
				if (this.mapping && (event.target as HTMLElement).closest('.pad[data-sound]')) event.stopPropagation();
			},
			true,
		);
	}

	private learnPad(event: PointerEvent, pad: HTMLElement): void {
		event.preventDefault();
		event.stopPropagation();
		for (const other of this.body.querySelectorAll('.rack-knob.learning, .pad.learning')) other.classList.remove('learning');
		pad.classList.add('learning');
		this.post({ type: 'rackPadMap', sound: pad.dataset.sound! });
	}

	/**
	 * The cards by section with an arrow between each: first the cards of what the part plays, then each card as the
	 * component that claims it draws it (or generic), then the firmware's place, and a scope at the end.
	 */
	private drawCards(view: RackView, drawing: RackDrawing): void {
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
			if (!first) row.appendChild(el('span', 'rack-arrow', '→'));
			row.appendChild(node);
			this.foldable(node, `${view.name}/${node.dataset.card ?? node.className}`);
		};
		for (const component of COMPONENTS) for (const node of component.lead?.(drawing) ?? []) place(node, 'notes');
		// A drum part's `s` and `bank` cards are its Sequence and Drum Rack, drawn above; a melody's `note` or `n` is its
		// Notes card.
		const claimed = new Set([...(view.drums?.claims ?? []), ...(view.generator?.kind === 'melody' ? melodyClaims(view.cards) : [])]);
		let root: HTMLElement | undefined;
		for (const card of view.cards) {
			if (claimed.has(card.id)) continue;
			const component = componentOf(card);
			const nodes = component?.draw ? component.draw(card, drawing) : [drawing.card(card)];
			for (const node of nodes) place(node, card.section);
			if (card.id === 'source') root = nodes[0];
		}
		// The firmware's panel goes right after the card that names it (`.s("vibefm1:<id>")`), else after the part's root.
		drawing.placeInstrument(root);
		if (view.body && !view.cards.length) this.body.appendChild(el('div', 'card-note', 'It gives the pattern back as it is. Add a device with +'));
		// The Rack of a part ends on a scope: the part's own `_scope()` card, or an Output card when it has none.
		if (!view.body && !view.cards.some((c) => isScopeCall(c.kind))) place(outputCard(drawing), 'other');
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
		this.cardFolds.push({ key, node });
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

	// ---- menus -------------------------------------------------------------------------

	private openAdd(anchor: HTMLElement): void {
		const view = this.view;
		if (!view) return;
		const entries = addGroups(view.addable).flatMap(({ category, group, items }): MenuEntry[] => [
			{ heading: group ? `${category}: ${group}` : category },
			...items.map(({ title, kind }) => ({ label: title, run: () => this.post({ type: 'rackAdd', kind }) })),
		]);
		showMenuUnder(anchor.getBoundingClientRect(), entries, 'end');
	}
}
