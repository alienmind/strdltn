// The Rack of the Devices view (UX-7) and its filter curve (UX-8): the cards of one part, left to right as the sound
// goes through them, with an arrow between. The host reads the cards from the code and writes every change back; this
// page draws them and sends what the hand does. See "Rack" in doc/ARCHITECTURE.md.
//
// A knob on a slider moves the sound at once (`move` on each step, the host sends it the way of a fader). A knob on a
// plain number changes only the code, when the hand lets go (`end`), as one edit. A modulated value shows a badge and
// does not turn. The filter curve draws the analytical response of the part's filters (src/shared/filterCurve.ts) over
// the part's live spectrum, which the engine sends only while the curve can be seen.
import type { FromDevices, RackPageState, RackView } from '../shared/devices.ts';
import { bandDb, curvePoints, type FilterBand, type FilterSlope, type FilterSpec, formants, freqToUnit, ghostSpecs, unitToFreq } from '../shared/filterCurve.ts';
import type { RackCard, RackChange, RackParam, RackSection } from '../shared/rack.ts';
import { drawKnob, knobSvg } from './knobs.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

const SECTION_TITLES: Record<RackSection, string> = { pattern: 'Pattern FX', source: 'Source', audio: 'Audio FX', send: 'Sends', other: 'Other' };
const FILTER_KINDS = new Set(['lowpass', 'highpass', 'bandpass', 'ftype']);
/** The Q axis of the curve's nodes, bottom to top. */
const Q_MAX = 24;
/** The dB axis of the curve. */
const DB_TOP = 24;
const DB_BOTTOM = -48;
/** A plain number written this long after the last wheel notch: one edit for a burst of notches. */
const WHEEL_PAUSE = 150;

interface KnobView {
	card: RackCard;
	param: RackParam;
	arc: SVGPathElement;
	needle: SVGLineElement;
	value: HTMLElement;
	current: number;
}

/** Where a knob's value sits on its arc, 0 to 1: on a log scale for a frequency. */
function toNorm(param: RackParam, value: number): number {
	if (param.log && param.min > 0) return Math.log(Math.max(param.min, value) / param.min) / Math.log(param.max / param.min);
	return (value - param.min) / (param.max - param.min || 1);
}

function fromNorm(param: RackParam, norm: number): number {
	const n = Math.max(0, Math.min(1, norm));
	const value = param.log && param.min > 0 ? param.min * Math.pow(param.max / param.min, n) : param.min + n * (param.max - param.min);
	return param.step ? Math.round(value / param.step) * param.step : value;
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
	private knobs: KnobView[] = [];
	private canvas?: HTMLCanvasElement;
	private filterCards: RackCard[] = [];
	/** The filter spec as the hand drags it: the code's until a node moves. */
	private spec?: FilterSpec;
	private bins: number[] = [];
	private spectrumFrames = 0;
	private spectrumWanted = false;
	private dragging = false;
	private later?: RackView;
	private wheelTimer?: ReturnType<typeof setTimeout>;
	private pending: RackChange[] = [];
	private popover?: HTMLElement;
	private readonly resize = new ResizeObserver(() => this.drawCurve());

	constructor(
		private readonly post: (message: FromDevices) => void,
		private readonly changed: () => void,
	) {
		this.root.hidden = true;
		this.root.title = '';
		document.addEventListener('pointerdown', (event) => {
			if (this.popover && !this.popover.contains(event.target as Node)) this.closePopover();
		});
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
		this.closePopover();
		this.draw();
		this.followSpectrum();
		this.changed();
	}

	/** A slider moved somewhere else (a fader, a MIDI knob): its knob here follows. */
	live(slider: number, value: number): void {
		if (this.dragging) return;
		for (const knob of this.knobs) if (knob.param.slider === slider) this.showValue(knob, value);
		let moved = false;
		for (const card of this.filterCards) {
			const param = card.params.find((p) => p.slider === slider);
			const band = this.spec?.bands.find((b) => b.type === card.kind);
			if (!param || !band) continue;
			if (param.name.endsWith('f')) band.freq = value;
			else if (param.name.endsWith('q')) band.q = value;
			moved = true;
		}
		if (moved) this.drawCurve();
	}

	spectrum(bins: number[]): void {
		this.bins = bins;
		this.spectrumFrames++;
		this.drawCurve();
		if (this.spectrumFrames === 1 || this.spectrumFrames % 40 === 0) this.changed();
	}

	/** The page was hidden or shown: the spectrum stops or starts with it. */
	visibility(): void {
		this.followSpectrum();
	}

	state(): RackPageState {
		const spec = this.spec;
		return {
			part: this.view?.name,
			cards: (this.view?.cards ?? []).map((c) => ({ id: c.id, title: c.title, bypassed: c.bypassed, knobs: this.knobs.filter((k) => k.card.id === c.id).length })),
			...(spec && this.canvas ? { curve: { bands: spec.bands.map((b) => ({ type: b.type, freq: b.freq, db: Math.round(bandDb(b, spec.slope, b.freq) * 100) / 100 })), slope: spec.slope } } : {}),
			spectrumFrames: this.spectrumFrames,
			spectrumNonzero: this.bins.filter((v) => v > 0).length,
		};
	}

	private followSpectrum(): void {
		const want = !!this.canvas && !this.folded && !this.root.hidden && !document.hidden;
		if (want === this.spectrumWanted) return;
		this.spectrumWanted = want;
		if (!want) this.bins = [];
		this.post({ type: 'rackSpectrum', on: want });
	}

	// ---- drawing ------------------------------------------------------------------------

	private draw(): void {
		const view = this.view;
		this.head.replaceChildren();
		this.body.replaceChildren();
		this.knobs = [];
		this.filterCards = [];
		this.canvas = undefined;
		this.resize.disconnect();
		if (!view) return;
		if (view.color) this.root.style.setProperty('--track-color', view.color);
		else this.root.style.removeProperty('--track-color');
		this.root.classList.toggle('folded', this.folded);
		this.root.classList.toggle('stale', !!view.stale);

		const fold = this.head.appendChild(el('button', 'fold'));
		fold.title = 'Fold or unfold the Rack';
		fold.addEventListener('click', () => {
			this.folded = !this.folded;
			this.root.classList.toggle('folded', this.folded);
			this.followSpectrum();
		});
		this.head.appendChild(el('span', 'swatch'));
		this.head.appendChild(el('span', 'rack-tag', 'RACK'));
		const name = this.head.appendChild(el('button', 'name rack-part', view.name || view.song.replace(/\.strudel$/, '')));
		name.title = `${view.label ? `${view.label}: ` : ''}click to show the part in the code. The Rack follows the part clicked in the Faders view or under the cursor.`;
		name.addEventListener('click', () => this.post({ type: 'rackReveal' }));
		this.head.appendChild(el('span', 'where', `${view.song}${view.playing ? '' : ' - stopped: knobs on plain numbers are heard on the next play'}`));
		this.head.appendChild(el('span', 'gap'));
		if (view.stale) this.head.appendChild(el('span', 'note', 'code does not parse, showing the last good state'));
		const add = this.head.appendChild(el('button', 'tool rack-add', '+ Add effect'));
		add.title = 'Append an effect to the part, with its default values';
		add.addEventListener('click', () => this.openAdd(add));

		const cards = view.cards.filter((c) => !FILTER_KINDS.has(c.kind));
		this.filterCards = view.cards.filter((c) => FILTER_KINDS.has(c.kind));
		this.spec = view.filter && { ...view.filter, bands: view.filter.bands.map((b) => ({ ...b })) };
		let section: RackSection | undefined;
		let group: HTMLElement | undefined;
		let first = true;
		const place = (node: HTMLElement, at: RackSection) => {
			if (at !== section) {
				section = at;
				group = this.body.appendChild(el('div', `rack-section ${at}`));
				group.dataset.section = at;
				group.appendChild(el('div', 'rack-label', SECTION_TITLES[at]));
				group.appendChild(el('div', 'rack-row'));
			}
			const rowEl = group!.lastElementChild as HTMLElement;
			if (!first) rowEl.appendChild(el('span', 'rack-arrow', '→'));
			first = false;
			rowEl.appendChild(node);
		};
		// The filter device stands where the first filter card would, in the audio section.
		let filterPlaced = false;
		for (const card of cards) {
			if (!filterPlaced && this.filterCards.length && card.section === 'audio' && card.order > 13) {
				place(this.filterDevice(), 'audio');
				filterPlaced = true;
			}
			if (!filterPlaced && this.filterCards.length && (card.section === 'send' || card.section === 'other')) {
				place(this.filterDevice(), 'audio');
				filterPlaced = true;
			}
			place(this.card(card), card.section);
		}
		if (!filterPlaced && this.filterCards.length) place(this.filterDevice(), 'audio');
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
		const cell = el('div', `knob-cell rack-knob ${param.kind}`);
		cell.dataset.param = param.name;
		if (param.kind === 'text') {
			cell.appendChild(el('span', 'rack-text', param.text ?? ''));
			cell.appendChild(el('span', 'pname', param.label));
			cell.title = `${param.call ?? param.name}(${param.text ?? ''}): edit it in the code`;
			return cell;
		}
		const dial = cell.appendChild(el('div', 'knob-dial'));
		const { svg, arc, needle } = knobSvg();
		dial.appendChild(svg);
		cell.appendChild(el('span', 'pname', param.label));
		const value = cell.appendChild(el('span', 'pvalue', ''));
		const knob: KnobView = { card, param, arc, needle, value, current: param.value ?? param.def };
		this.knobs.push(knob);
		this.showValue(knob, knob.current);
		const call = `.${param.call ?? param.name}()`;
		if (param.kind === 'modulated') {
			value.textContent = '~ modulated';
			cell.title = `${call} follows ${param.text}: a pattern or a signal, so the knob does not change it. Edit it in the code`;
			return cell;
		}
		if (card.bypassed) {
			cell.title = `${card.title} is bypassed. Turn it on to change ${param.label}`;
			return cell;
		}
		cell.tabIndex = 0;
		cell.title =
			param.kind === 'slider'
				? `${param.label}: a slider, so it moves the sound at once. Drag up or down, Shift for fine, double-click for ${param.def}`
				: param.kind === 'missing'
					? `${param.label}: not in the code yet. Turn it and ${call} is written when you let go. Right-click to pin it as a slider`
					: `${param.label}: a plain number, written when you let go (the song plays it on its next evaluation). Right-click to pin it as a slider`;
		const send = (phase: 'move' | 'end') => this.post({ type: 'rackKnob', changes: [{ card: card.id, param: param.name, value: knob.current }], phase });
		dial.addEventListener('pointerdown', (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			dial.setPointerCapture(event.pointerId);
			this.dragging = true;
			cell.classList.add('dragging');
			let lastY = event.clientY;
			let norm = toNorm(param, knob.current);
			const move = (ev: PointerEvent) => {
				norm = Math.max(0, Math.min(1, norm + ((lastY - ev.clientY) / 140) * (ev.shiftKey ? 0.1 : 1)));
				lastY = ev.clientY;
				this.showValue(knob, fromNorm(param, norm));
				if (param.kind === 'slider') send('move');
			};
			const end = () => {
				cell.classList.remove('dragging');
				dial.removeEventListener('pointermove', move);
				dial.removeEventListener('pointerup', end);
				dial.removeEventListener('pointercancel', end);
				send('end');
			};
			dial.addEventListener('pointermove', move);
			dial.addEventListener('pointerup', end);
			dial.addEventListener('pointercancel', end);
		});
		dial.addEventListener('dblclick', () => {
			this.showValue(knob, param.def);
			send('end');
		});
		cell.addEventListener(
			'wheel',
			(event) => {
				event.preventDefault();
				const step = event.shiftKey ? 0.005 : 0.025;
				this.showValue(knob, fromNorm(param, toNorm(param, knob.current) + (event.deltaY < 0 ? step : -step)));
				if (param.kind === 'slider') send('move');
				this.wheel({ card: card.id, param: param.name, value: knob.current });
			},
			{ passive: false },
		);
		cell.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.menu(event.clientX, event.clientY, [
				...(param.kind !== 'slider' ? [{ label: 'Pin as slider', run: () => this.post({ type: 'rackPin', card: card.id, param: param.name }) }] : []),
				{
					label: `Reset to default (${param.def})`,
					run: () => {
						this.showValue(knob, param.def);
						send('end');
					},
				},
			]);
		});
		return cell;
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

	private showValue(knob: KnobView, value: number): void {
		knob.current = value;
		const { param } = knob;
		const origin = param.min < 0 && param.max > 0 && !param.log ? toNorm(param, 0) : 0;
		drawKnob(knob.arc, knob.needle, toNorm(param, value), origin);
		if (param.kind !== 'modulated') knob.value.textContent = shown(value, param);
	}

	// ---- the filter device ----------------------------------------------------------------

	private filterDevice(): HTMLElement {
		const node = el('div', 'rack-card filter-device');
		node.dataset.card = 'filter';
		const head = node.appendChild(el('div', 'card-head'));
		head.appendChild(el('span', 'title', 'Filter'));
		const slope = this.spec?.slope ?? '12db';
		const pills = head.appendChild(el('span', 'slope-pills'));
		for (const [value, label] of [['12db', '12dB'], ['24db', '24dB'], ['ladder', 'Ladder']] as [FilterSlope, string][]) {
			const pill = pills.appendChild(el('button', `pg-pill${slope === value ? ' on' : ''}`, label));
			pill.title = value === 'ladder' ? ".ftype('ladder'): superdough's ladder worklet. The curve of a ladder is an approximation" : `.ftype('${value}')`;
			pill.addEventListener('click', () => this.post({ type: 'rackSlope', slope: value }));
		}
		const canvas = node.appendChild(el('canvas', 'filter-curve'));
		canvas.title = 'Drag a node: left and right is the frequency, up and down the Q. Wheel on a node: fine Q. Double-click where there is no filter: add the nearest missing one';
		this.canvas = canvas;
		this.curveEvents(canvas);
		this.resize.observe(canvas);
		if (slope === 'ladder') node.appendChild(el('div', 'card-note', 'Ladder: the curve is approximate'));
		const knobs = node.appendChild(el('div', 'filter-bands'));
		for (const card of this.filterCards) {
			if (card.kind === 'ftype' && !card.bypassed) continue;
			const band = knobs.appendChild(this.card(card));
			band.classList.add('band', card.kind);
		}
		requestAnimationFrame(() => this.drawCurve());
		return node;
	}

	/** The node of each band on the canvas: x the frequency, y the Q. */
	private nodes(width: number, height: number): { band: FilterBand; card: RackCard; x: number; y: number }[] {
		return (this.spec?.bands ?? []).flatMap((band) => {
			const card = this.filterCards.find((c) => c.kind === band.type && !c.bypassed);
			if (!card) return [];
			return [{ band, card, x: freqToUnit(band.freq) * width, y: height - (Math.max(0, Math.min(Q_MAX, band.q)) / Q_MAX) * height }];
		});
	}

	private curveEvents(canvas: HTMLCanvasElement): void {
		const at = (event: MouseEvent) => {
			const box = canvas.getBoundingClientRect();
			return { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height };
		};
		const hit = (event: MouseEvent) => {
			const p = at(event);
			return this.nodes(p.width, p.height).find((n) => Math.hypot(n.x - p.x, n.y - p.y) < 10);
		};
		const params = (card: RackCard) => {
			const f = card.params.find((p) => /^(lpf|hpf|bpf)$/.test(p.name));
			const q = card.params.find((p) => /^(lpq|hpq|bpq)$/.test(p.name));
			const editable = (p?: RackParam) => !!p && (p.kind === 'slider' || p.kind === 'literal' || p.kind === 'missing');
			return { f: editable(f) ? f : undefined, q: editable(q) ? q : undefined };
		};
		canvas.addEventListener('pointerdown', (event) => {
			const node = hit(event);
			if (!node || event.button !== 0) return;
			event.preventDefault();
			canvas.setPointerCapture(event.pointerId);
			this.dragging = true;
			const { f, q } = params(node.card);
			const changes = (): RackChange[] => [
				...(f ? [{ card: node.card.id, param: f.name, value: Math.round(node.band.freq) }] : []),
				...(q ? [{ card: node.card.id, param: q.name, value: Math.round(node.band.q * 100) / 100 }] : []),
			];
			const move = (ev: PointerEvent) => {
				const p = at(ev);
				if (f) node.band.freq = unitToFreq(p.x / p.width);
				if (q) node.band.q = Math.max(node.band.type === 'bandpass' ? 0.1 : 0, Math.min(Q_MAX, ((p.height - p.y) / p.height) * Q_MAX));
				this.drawCurve();
				const live = changes().filter((c) => node.card.params.find((p2) => p2.name === c.param)?.kind === 'slider');
				if (live.length) this.post({ type: 'rackKnob', changes: live, phase: 'move' });
			};
			const end = () => {
				canvas.removeEventListener('pointermove', move);
				canvas.removeEventListener('pointerup', end);
				canvas.removeEventListener('pointercancel', end);
				const all = changes();
				if (all.length) this.post({ type: 'rackKnob', changes: all, phase: 'end' });
			};
			canvas.addEventListener('pointermove', move);
			canvas.addEventListener('pointerup', end);
			canvas.addEventListener('pointercancel', end);
		});
		canvas.addEventListener(
			'wheel',
			(event) => {
				const node = hit(event);
				const { q } = node ? params(node.card) : { q: undefined };
				if (!node || !q) return;
				event.preventDefault();
				node.band.q = Math.max(node.band.type === 'bandpass' ? 0.1 : 0, Math.min(Q_MAX, node.band.q + (event.deltaY < 0 ? 0.25 : -0.25)));
				this.drawCurve();
				if (q.kind === 'slider') this.post({ type: 'rackKnob', changes: [{ card: node.card.id, param: q.name, value: node.band.q }], phase: 'move' });
				this.wheel({ card: node.card.id, param: q.name, value: Math.round(node.band.q * 100) / 100 });
			},
			{ passive: false },
		);
		canvas.addEventListener('dblclick', (event) => {
			if (hit(event)) return;
			const p = at(event);
			const freq = Math.round(unitToFreq(p.x / p.width));
			const missing = (['highpass', 'bandpass', 'lowpass'] as const).filter((kind) => !this.filterCards.some((c) => c.kind === kind && !c.bypassed));
			if (!missing.length) return;
			// The nearest missing filter: a high-pass lives low, a low-pass high, a band-pass in the middle.
			const home: Record<string, number> = { highpass: 100, bandpass: 1000, lowpass: 5000 };
			const kind = missing.sort((a, b) => Math.abs(Math.log(freq / home[a])) - Math.abs(Math.log(freq / home[b])))[0];
			const name = kind === 'highpass' ? 'hpf' : kind === 'bandpass' ? 'bpf' : 'lpf';
			this.post({ type: 'rackAdd', kind, values: { [name]: freq } });
		});
	}

	private drawCurve(): void {
		const canvas = this.canvas;
		if (!canvas?.isConnected) return;
		const ratio = devicePixelRatio || 1;
		const width = Math.max(1, canvas.clientWidth);
		const height = Math.max(1, canvas.clientHeight);
		canvas.width = width * ratio;
		canvas.height = height * ratio;
		const g = canvas.getContext('2d')!;
		g.setTransform(ratio, 0, 0, ratio, 0, 0);
		g.clearRect(0, 0, width, height);
		const style = getComputedStyle(canvas);
		const color = style.color;
		const grid = style.getPropertyValue('--curve-grid').trim() || 'rgba(128,128,128,.25)';
		const label = style.getPropertyValue('--curve-label').trim() || 'rgba(128,128,128,.8)';
		const yOf = (db: number) => ((DB_TOP - Math.max(DB_BOTTOM, Math.min(DB_TOP, db))) / (DB_TOP - DB_BOTTOM)) * height;
		// Grid: decades and the 0 dB line.
		g.font = '9px var(--vscode-font-family, sans-serif)';
		g.lineWidth = 1;
		for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
			const x = Math.round(freqToUnit(f) * width) + 0.5;
			g.strokeStyle = grid;
			g.beginPath();
			g.moveTo(x, 0);
			g.lineTo(x, height);
			g.stroke();
			if ([100, 1000, 10000].includes(f)) {
				g.fillStyle = label;
				g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 2, height - 3);
			}
		}
		for (const db of [12, 0, -12, -24, -36]) {
			const y = Math.round(yOf(db)) + 0.5;
			g.strokeStyle = grid;
			g.globalAlpha = db === 0 ? 1 : 0.5;
			g.beginPath();
			g.moveTo(0, y);
			g.lineTo(width, y);
			g.stroke();
			g.globalAlpha = 1;
		}
		// The part's spectrum, as bars under the curve.
		if (this.bins.length) {
			g.fillStyle = color;
			g.globalAlpha = 0.22;
			const w = width / this.bins.length;
			this.bins.forEach((v, i) => {
				const h = (v / 255) * height;
				g.fillRect(i * w, height - h, Math.max(1, w - 1), h);
			});
			g.globalAlpha = 1;
		}
		const spec = this.spec;
		if (!spec) return;
		// Vowel formants.
		const marks = formants(spec.vowel);
		if (marks) {
			g.strokeStyle = label;
			g.setLineDash([2, 3]);
			marks.forEach((f, i) => {
				const x = freqToUnit(f) * width;
				g.beginPath();
				g.moveTo(x, 0);
				g.lineTo(x, height);
				g.stroke();
				g.fillStyle = label;
				g.fillText(`F${i + 1}`, x + 2, 10);
			});
			g.setLineDash([]);
		}
		const path = (s: FilterSpec) => {
			const points = curvePoints(s, Math.max(64, Math.round(width / 2)));
			g.beginPath();
			points.forEach((p, i) => {
				const x = freqToUnit(p.freq) * width;
				const y = yOf(p.db);
				if (i) g.lineTo(x, y);
				else g.moveTo(x, y);
			});
		};
		g.strokeStyle = color;
		g.lineWidth = 1;
		g.setLineDash([4, 3]);
		for (const ghost of ghostSpecs(spec)) {
			path(ghost);
			g.stroke();
		}
		g.setLineDash([]);
		if (spec.bands.length) {
			g.lineWidth = 2;
			path(spec);
			g.stroke();
		}
		// The nodes: high-pass cyan, band-pass amber, low-pass the track color.
		const tint: Record<string, string> = {
			highpass: style.getPropertyValue('--rack-hpf').trim() || color,
			bandpass: style.getPropertyValue('--rack-bpf').trim() || color,
			lowpass: color,
		};
		for (const node of this.nodes(width, height)) {
			g.beginPath();
			g.arc(node.x, node.y, 5, 0, Math.PI * 2);
			g.fillStyle = tint[node.band.type];
			g.strokeStyle = style.getPropertyValue('--curve-cap').trim() || '#000';
			g.lineWidth = 1.5;
			if (node.band.modulated) {
				g.strokeStyle = tint[node.band.type];
				g.stroke();
			} else {
				g.fill();
				g.stroke();
			}
		}
	}

	// ---- popovers ----------------------------------------------------------------------

	private closePopover(): void {
		this.popover?.remove();
		this.popover = undefined;
	}

	private menu(x: number, y: number, items: { label: string; run: () => void }[]): void {
		this.closePopover();
		const menu = document.body.appendChild(el('div', 'knob-menu'));
		this.popover = menu;
		for (const item of items) {
			const button = menu.appendChild(el('button', 'knob-menu-item', item.label));
			button.addEventListener('click', () => {
				this.closePopover();
				item.run();
			});
		}
		const box = menu.getBoundingClientRect();
		menu.style.left = `${Math.max(4, Math.min(window.innerWidth - box.width - 6, x))}px`;
		menu.style.top = `${Math.max(4, Math.min(window.innerHeight - box.height - 6, y))}px`;
	}

	private openAdd(anchor: HTMLElement): void {
		const view = this.view;
		if (!view) return;
		this.closePopover();
		const pop = document.body.appendChild(el('div', 'knob-menu rack-add-pop'));
		this.popover = pop;
		let section: RackSection | undefined;
		for (const item of view.addable) {
			if (item.section !== section) {
				section = item.section;
				pop.appendChild(el('div', 'rack-add-head', SECTION_TITLES[section]));
			}
			const button = pop.appendChild(el('button', 'knob-menu-item', item.title));
			button.addEventListener('click', () => {
				this.closePopover();
				this.post({ type: 'rackAdd', kind: item.kind });
			});
		}
		const rect = anchor.getBoundingClientRect();
		const box = pop.getBoundingClientRect();
		pop.style.left = `${Math.max(4, Math.min(window.innerWidth - box.width - 6, rect.right - box.width))}px`;
		pop.style.top = `${Math.max(4, Math.min(window.innerHeight - box.height - 6, rect.bottom + 4))}px`;
	}
}
