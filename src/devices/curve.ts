// The filter curve of the Rack (UX-8): the analytical response of a part's filters (src/shared/filterCurve.ts) over the
// part's live spectrum, with a node per filter. A node is dragged (left and right the frequency, up and down the Q),
// wheeled (fine Q), and a double click where there is no filter adds the nearest missing one. Colors come from the
// canvas's CSS (`.filter-curve` in devices.css), so it follows the theme.
import type { FromDevices } from '../shared/devices.ts';
import { bandDb, curvePoints, type FilterBand, type FilterSpec, formants, freqToUnit, ghostSpecs, unitToFreq } from '../shared/filterCurve.ts';
import { FILTER_BANDS } from '../shared/rack/components/lpf.ts';
import type { RackCard, RackChange, RackParam } from '../shared/rack/types.ts';
import { cssContext, fitCanvas } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';
import { perf } from './perf.ts';

/** The Q axis of the curve's nodes, bottom to top. */
const Q_MAX = 24;
/** The dB axis of the curve. */
const DB_TOP = 24;
const DB_BOTTOM = -48;
const FREQ_PARAM = /^(lpf|hpf|bpf)$/;
const Q_PARAM = /^(lpq|hpq|bpq)$/;

export interface CurveHost {
	post(message: FromDevices): void;
	/** A node is in the hand: new cards from the host wait until it is let go. */
	hold(): void;
	/** A wheel notch on a plain number: written once the notches stop. */
	wheel(change: RackChange): void;
}

interface CurveNode {
	band: FilterBand;
	card: RackCard;
	x: number;
	y: number;
}

interface CurveColors {
	line: string;
	grid: string;
	label: string;
	cap: string;
	tint: Record<string, string>;
}

/** The frequency and Q parameters of a filter card that a node may write: not a modulated one. */
function nodeParams(card: RackCard): { f?: RackParam; q?: RackParam } {
	const editable = (p?: RackParam) => (p && (p.kind === 'slider' || p.kind === 'literal' || p.kind === 'missing') ? p : undefined);
	return { f: editable(card.params.find((p) => FREQ_PARAM.test(p.name))), q: editable(card.params.find((p) => Q_PARAM.test(p.name))) };
}

/** The card kind of a band type: `lpf` for a lowpass. */
const kindOf = (type: FilterBand['type']) => FILTER_BANDS.find((b) => b.type === type)?.kind;

const clampQ = (band: FilterBand, q: number) => Math.max(band.type === 'bandpass' ? 0.1 : 0, Math.min(Q_MAX, q));

export class FilterCurve {
	readonly root = el('div', 'curve-box');
	private readonly canvas = this.root.appendChild(el('canvas', 'filter-curve'));
	private readonly resize = new ResizeObserver(() => this.draw());
	private bins: number[] = [];
	/** Frames of spectrum drawn, for the integration test. */
	frames = 0;

	/** `spec` is a copy the hand may change: the code's until a node moves. */
	constructor(
		private readonly cards: RackCard[],
		readonly spec: FilterSpec | undefined,
		private readonly host: CurveHost,
	) {
		const ladder = spec?.slope === 'ladder';
		this.canvas.title = `Drag a node: left and right is the frequency, up and down the Q. Wheel on a node: fine Q. Double-click where there is no filter: add the nearest missing one${ladder ? '. Ladder: the curve is approximate' : ''}`;
		this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
		this.canvas.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
		this.canvas.addEventListener('dblclick', (event) => this.addFilter(event));
		this.resize.observe(this.canvas);
		requestAnimationFrame(() => this.draw());
	}

	dispose(): void {
		this.resize.disconnect();
	}

	setBins(bins: number[]): void {
		if (perf.has('no-curve')) return;
		this.bins = bins;
		this.frames++;
		this.draw();
	}

	/** How many bins of the last spectrum are above silence, for the integration test. */
	get loudBins(): number {
		return this.bins.filter((v) => v > 0).length;
	}

	/** The bands as the curve shows them, for the integration test. */
	state(): { bands: { type: string; freq: number; db: number }[]; slope: FilterSpec['slope'] } | undefined {
		const spec = this.spec;
		if (!spec) return undefined;
		return { bands: spec.bands.map((b) => ({ type: b.type, freq: b.freq, db: Math.round(bandDb(b, spec.slope, b.freq) * 100) / 100 })), slope: spec.slope };
	}

	/** A filter's frequency or Q changed (a knob in the hand, a slider elsewhere): its band follows. True if it moved. */
	moveBand(card: RackCard, param: RackParam, value: number): boolean {
		const band = this.spec?.bands.find((b) => kindOf(b.type) === card.kind);
		if (!band) return false;
		if (FREQ_PARAM.test(param.name)) band.freq = value;
		else if (Q_PARAM.test(param.name)) band.q = value;
		else return false;
		this.draw();
		return true;
	}

	// ---- gestures -------------------------------------------------------------------------------------------------------

	private local(event: MouseEvent): { x: number; y: number; width: number; height: number } {
		const box = this.canvas.getBoundingClientRect();
		return { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height };
	}

	/** The node of each band: x the frequency, y the Q. */
	private nodes(width: number, height: number): CurveNode[] {
		return (this.spec?.bands ?? []).flatMap((band) => {
			const card = this.cards.find((c) => c.kind === kindOf(band.type) && !c.bypassed);
			return card ? [{ band, card, x: freqToUnit(band.freq) * width, y: height - (Math.max(0, Math.min(Q_MAX, band.q)) / Q_MAX) * height }] : [];
		});
	}

	private hit(event: MouseEvent): CurveNode | undefined {
		const p = this.local(event);
		return this.nodes(p.width, p.height).find((n) => Math.hypot(n.x - p.x, n.y - p.y) < 10);
	}

	private pointerDown(event: PointerEvent): void {
		const node = this.hit(event);
		if (!node || event.button !== 0) return;
		event.preventDefault();
		this.canvas.setPointerCapture(event.pointerId);
		this.host.hold();
		const { f, q } = nodeParams(node.card);
		const changes = (): RackChange[] => [
			...(f ? [{ card: node.card.id, param: f.name, value: Math.round(node.band.freq) }] : []),
			...(q ? [{ card: node.card.id, param: q.name, value: Math.round(node.band.q * 100) / 100 }] : []),
		];
		const move = (ev: PointerEvent) => {
			const p = this.local(ev);
			if (f) node.band.freq = unitToFreq(p.x / p.width);
			if (q) node.band.q = clampQ(node.band, ((p.height - p.y) / p.height) * Q_MAX);
			this.draw();
			// A slider moves the sound at once; a plain number waits for the release.
			const live = changes().filter((c) => node.card.params.find((p2) => p2.name === c.param)?.kind === 'slider');
			if (live.length) this.host.post({ type: 'rackKnob', changes: live, phase: 'move' });
		};
		const end = () => {
			this.canvas.removeEventListener('pointermove', move);
			this.canvas.removeEventListener('pointerup', end);
			this.canvas.removeEventListener('pointercancel', end);
			const all = changes();
			if (all.length) this.host.post({ type: 'rackKnob', changes: all, phase: 'end' });
		};
		this.canvas.addEventListener('pointermove', move);
		this.canvas.addEventListener('pointerup', end);
		this.canvas.addEventListener('pointercancel', end);
	}

	private wheel(event: WheelEvent): void {
		const node = this.hit(event);
		const q = node && nodeParams(node.card).q;
		if (!node || !q) return;
		event.preventDefault();
		node.band.q = clampQ(node.band, node.band.q + (event.deltaY < 0 ? 0.25 : -0.25));
		this.draw();
		if (q.kind === 'slider') this.host.post({ type: 'rackKnob', changes: [{ card: node.card.id, param: q.name, value: node.band.q }], phase: 'move' });
		this.host.wheel({ card: node.card.id, param: q.name, value: Math.round(node.band.q * 100) / 100 });
	}

	/** The nearest missing filter: a high-pass lives low, a low-pass high, a band-pass in the middle. */
	private addFilter(event: MouseEvent): void {
		if (this.hit(event)) return;
		const p = this.local(event);
		const freq = Math.round(unitToFreq(p.x / p.width));
		const home: Record<FilterBand['type'], number> = { highpass: 100, bandpass: 1000, lowpass: 5000 };
		const missing = FILTER_BANDS.filter((band) => !this.cards.some((c) => c.kind === band.kind && !c.bypassed));
		const band = missing.sort((a, b) => Math.abs(Math.log(freq / home[a.type])) - Math.abs(Math.log(freq / home[b.type])))[0];
		if (!band) return;
		this.host.post({ type: 'rackAdd', kind: band.kind, values: { [band.freq]: freq } });
	}

	// ---- drawing --------------------------------------------------------------------------------------------------------

	private colors(): CurveColors {
		const style = getComputedStyle(this.canvas);
		const line = style.color;
		const read = (name: string) => style.getPropertyValue(name).trim() || line;
		return { line, grid: read('--curve-grid'), label: read('--curve-label'), cap: read('--curve-cap'), tint: { highpass: read('--rack-hpf'), bandpass: read('--rack-bpf'), lowpass: line } };
	}

	draw(): void {
		if (!this.canvas.isConnected) return;
		const width = Math.max(1, this.canvas.clientWidth);
		const height = Math.max(1, this.canvas.clientHeight);
		fitCanvas(this.canvas, width, height);
		const g = cssContext(this.canvas);
		g.clearRect(0, 0, width, height);
		const colors = this.colors();
		const yOf = (db: number) => ((DB_TOP - Math.max(DB_BOTTOM, Math.min(DB_TOP, db))) / (DB_TOP - DB_BOTTOM)) * height;
		this.drawGrid(g, width, height, colors, yOf);
		this.drawSpectrum(g, width, height, colors);
		if (!this.spec) return;
		this.drawFormants(g, width, height, colors);
		this.drawResponse(g, width, colors, yOf);
		this.drawNodes(g, width, height, colors);
	}

	/** Decades and the 0 dB line. */
	private drawGrid(g: CanvasRenderingContext2D, width: number, height: number, colors: CurveColors, yOf: (db: number) => number): void {
		g.font = '9px var(--vscode-font-family, sans-serif)';
		g.lineWidth = 1;
		g.strokeStyle = colors.grid;
		for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
			const x = Math.round(freqToUnit(f) * width) + 0.5;
			g.beginPath();
			g.moveTo(x, 0);
			g.lineTo(x, height);
			g.stroke();
			if (f === 100 || f === 1000 || f === 10000) {
				g.fillStyle = colors.label;
				g.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 2, height - 3);
			}
		}
		for (const db of [12, 0, -12, -24, -36]) {
			const y = Math.round(yOf(db)) + 0.5;
			g.globalAlpha = db === 0 ? 1 : 0.5;
			g.beginPath();
			g.moveTo(0, y);
			g.lineTo(width, y);
			g.stroke();
		}
		g.globalAlpha = 1;
	}

	/** The part's spectrum, as bars under the curve. */
	private drawSpectrum(g: CanvasRenderingContext2D, width: number, height: number, colors: CurveColors): void {
		if (!this.bins.length) return;
		g.fillStyle = colors.line;
		g.globalAlpha = 0.22;
		const w = width / this.bins.length;
		this.bins.forEach((v, i) => {
			const h = (v / 255) * height;
			g.fillRect(i * w, height - h, Math.max(1, w - 1), h);
		});
		g.globalAlpha = 1;
	}

	/** The three formants of `.vowel()`, as dotted lines. */
	private drawFormants(g: CanvasRenderingContext2D, width: number, height: number, colors: CurveColors): void {
		const marks = formants(this.spec?.vowel);
		if (!marks) return;
		g.strokeStyle = colors.label;
		g.fillStyle = colors.label;
		g.setLineDash([2, 3]);
		marks.forEach((f, i) => {
			const x = freqToUnit(f) * width;
			g.beginPath();
			g.moveTo(x, 0);
			g.lineTo(x, height);
			g.stroke();
			g.fillText(`F${i + 1}`, x + 2, 10);
		});
		g.setLineDash([]);
	}

	/** The response, and dashed copies at the ends of a modulated frequency. */
	private drawResponse(g: CanvasRenderingContext2D, width: number, colors: CurveColors, yOf: (db: number) => number): void {
		const spec = this.spec;
		if (!spec) return;
		const path = (s: FilterSpec) => {
			g.beginPath();
			curvePoints(s, Math.max(64, Math.round(width / 2))).forEach((p, i) => {
				const x = freqToUnit(p.freq) * width;
				if (i) g.lineTo(x, yOf(p.db));
				else g.moveTo(x, yOf(p.db));
			});
		};
		g.strokeStyle = colors.line;
		g.lineWidth = 1;
		g.setLineDash([4, 3]);
		for (const ghost of ghostSpecs(spec)) {
			path(ghost);
			g.stroke();
		}
		g.setLineDash([]);
		if (!spec.bands.length) return;
		g.lineWidth = 2;
		path(spec);
		g.stroke();
	}

	/** The nodes: high-pass cyan, band-pass amber, low-pass the track color; hollow when modulated. */
	private drawNodes(g: CanvasRenderingContext2D, width: number, height: number, colors: CurveColors): void {
		for (const node of this.nodes(width, height)) {
			const tint = colors.tint[node.band.type] ?? colors.line;
			g.beginPath();
			g.arc(node.x, node.y, 5, 0, Math.PI * 2);
			g.lineWidth = 1.5;
			g.fillStyle = tint;
			g.strokeStyle = node.band.modulated ? tint : colors.cap;
			if (!node.band.modulated) g.fill();
			g.stroke();
		}
	}
}
