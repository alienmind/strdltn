// The level meters of the Mixer. As Live's: two bars, left and right, on a scale from 0 down to 60 dB, behind the gain
// fader, and above them the highest peak so far ("-Inf" before any sound, orange above 0 dB, where it clips at the
// speakers). A click on it starts the peak again. The engine sends each chain's peak of the last 50 ms in dBFS with the
// levels (`ScopeFrame.peak`, see "Level meters" in doc/ARCHITECTURE.md); `@master` is the whole mix.
//
// Drawing: at most once per animation frame, and only the meters whose picture changed. The size of each canvas comes
// from a ResizeObserver, never read while drawing: a read after the page wrote to the DOM forces a layout. A backing
// store is set only when the size changed, since setting `width` reallocates it.
import { clearHold, emptyMeter, feedMeter, METER_FLOOR, type MeterState } from '../shared/meter.ts';
import type { ScopeFrame } from '../shared/protocol.ts';
import { el } from '../ui/dom.ts';

/** Space above 0 dB and below -60 dB in the well, in CSS pixels: where the fader's thumb can still reach. */
const METER_PAD = 7;
/** The width of the fader's lane at the left of the meter, in CSS pixels. Matches `.meter-well input` in mixer.css. */
const METER_LANE = 13;

interface Drawn {
	key: string;
	/** CSS pixels, from the ResizeObserver. */
	width: number;
	height: number;
	/** The tick color (`color` of the canvas), read when the size changes. */
	color: string;
	/** What was drawn last: a canvas whose picture would be the same is not drawn again. */
	picture: string;
}

export class Meters {
	private readonly states = new Map<string, MeterState>();
	private readonly canvases = new Map<HTMLCanvasElement, Drawn>();
	private readonly holds = new Map<HTMLElement, string>();
	private frame = 0;
	private shown = true;
	/** `old-meters`: every meter drawn on every feed, the size read and the store set each time. For a measurement. */
	legacy = false;
	/** `meters-dpr1`: one store pixel per CSS pixel. */
	lowRes = false;
	private readonly resize = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const drawn = this.canvases.get(entry.target as HTMLCanvasElement);
			if (!drawn) continue;
			drawn.width = entry.contentRect.width;
			drawn.height = entry.contentRect.height;
			drawn.color = getComputedStyle(entry.target).color;
			drawn.picture = '';
		}
		this.schedule();
	});

	/** `chainOf` is the index of a part by its label, -1 when the Mixer shows no such part. */
	constructor(
		private readonly strips: HTMLElement,
		private readonly chainOf: (label: string) => number,
	) {}

	private state(key: string): MeterState {
		let state = this.states.get(key);
		if (!state) this.states.set(key, (state = emptyMeter()));
		return state;
	}

	/** Hidden meters take no frames: they are neither fed nor drawn. Shown again, they start from silence. */
	show(on: boolean): void {
		this.shown = on;
		if (on) this.schedule();
	}

	feed(frames: ScopeFrame[]): void {
		if (!this.shown) return;
		const now = performance.now();
		for (const frame of frames) {
			if (!frame.peak) continue;
			const key = frame.chain === '@master' ? 'master' : String(this.chainOf(frame.chain));
			if (key === '-1') continue;
			feedMeter(this.state(key), frame.peak, now);
		}
		if (this.legacy) this.drawLegacy();
		else this.schedule();
	}

	/** The song stopped: the bars drop, the peak numbers stay. */
	silence(): void {
		for (const state of this.states.values()) state.left = state.right = -Infinity;
		this.schedule();
	}

	/** Turns a fader box into a metered one: the meter in a well behind the fader, the peak above. */
	add(box: HTMLElement, key: string): void {
		box.classList.add('metered');
		const input = box.querySelector('input');
		const well = el('div', 'meter-well');
		const canvas = well.appendChild(el('canvas', 'meter'));
		canvas.dataset.meter = key;
		this.canvases.set(canvas, { key, width: 0, height: 0, color: '', picture: '' });
		well.appendChild(meterScale());
		this.resize.observe(canvas);
		if (input) {
			input.replaceWith(well);
			well.appendChild(input);
		} else box.appendChild(well);
		const top = box.querySelector(':scope > .top');
		const hold = this.peakHold(key);
		if (top) top.replaceWith(hold);
		else box.insertBefore(hold, well);
	}

	private peakHold(key: string): HTMLElement {
		const hold = el('button', 'peakhold', '-Inf');
		hold.dataset.meter = key;
		this.holds.set(hold, '-Inf');
		hold.title = 'Peak: the highest level of the last 3 seconds, in dB below full scale. Orange: it went above 0 and clipped. Click to clear';
		hold.addEventListener('click', () => {
			clearHold(this.state(key));
			this.schedule();
		});
		return hold;
	}

	private schedule(): void {
		if (!this.frame && this.shown) this.frame = requestAnimationFrame(() => this.draw());
	}

	/** Draws the meters whose picture changed and writes the peak numbers that changed. Forgets the ones a redraw removed. */
	draw(): void {
		this.frame = 0;
		for (const [canvas, drawn] of this.canvases) {
			if (!canvas.isConnected) {
				this.resize.unobserve(canvas);
				this.canvases.delete(canvas);
				continue;
			}
			const state = this.state(drawn.key);
			const picture = pictureOf(state, drawn.height);
			if (picture === drawn.picture || !drawn.width) continue;
			drawn.picture = picture;
			const ratio = this.lowRes ? 1 : devicePixelRatio;
			const width = Math.max(1, Math.round(drawn.width * ratio));
			const height = Math.max(1, Math.round(drawn.height * ratio));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			const g = canvas.getContext('2d');
			if (g) drawMeter(g, { width, height, ratio, master: drawn.key === 'master', color: drawn.color }, state);
		}
		for (const [hold, text] of this.holds) {
			if (!hold.isConnected) {
				this.holds.delete(hold);
				continue;
			}
			const state = this.state(hold.dataset.meter ?? '');
			const next = `${Number.isFinite(state.hold) ? state.hold.toFixed(2) : '-Inf'}${state.clipped ? '!' : ''}`;
			if (next === text) continue;
			this.holds.set(hold, next);
			hold.textContent = next.replace('!', '');
			hold.classList.toggle('over', state.clipped);
		}
	}

	/** The old way, for a measurement: every canvas sized from its layout and drawn, every number written. */
	private drawLegacy(): void {
		for (const canvas of this.strips.querySelectorAll<HTMLCanvasElement>('canvas.meter')) {
			if (!canvas.isConnected) continue;
			const ratio = devicePixelRatio;
			const width = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio)));
			const height = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio)));
			const g = canvas.getContext('2d');
			if (g) drawMeter(g, { width, height, ratio, master: canvas.dataset.meter === 'master', color: getComputedStyle(canvas).color }, this.state(canvas.dataset.meter ?? ''));
		}
		for (const hold of this.strips.querySelectorAll<HTMLElement>('.peakhold')) {
			const state = this.state(hold.dataset.meter ?? '');
			hold.textContent = Number.isFinite(state.hold) ? state.hold.toFixed(2) : '-Inf';
			hold.classList.toggle('over', state.clipped);
		}
	}
}

/** The levels a meter shows, to a quarter of a dB: two feeds that round the same draw the same picture. */
function pictureOf(state: MeterState, height: number): string {
	const q = (db: number) => (db > METER_FLOOR ? Math.round(db * 4) : -1);
	return `${height}:${q(state.left)}:${q(state.right)}:${q(state.holdL)}:${q(state.holdR)}:${state.clipped ? 1 : 0}`;
}

interface MeterPlace {
	/** Store pixels. */
	width: number;
	height: number;
	ratio: number;
	master: boolean;
	color: string;
}

function drawMeter(g: CanvasRenderingContext2D, at: MeterPlace, state: MeterState): void {
	const { width, height, ratio: dpr } = at;
	g.clearRect(0, 0, width, height);
	const pad = METER_PAD * dpr;
	const clipCap = 3 * dpr;
	const top = pad + clipCap + dpr;
	const bottom = height - pad;
	const y = (db: number) => top + (Math.min(0, Math.max(METER_FLOOR, db)) / METER_FLOOR) * (bottom - top);
	const bar = (at.master ? 7 : 5) * dpr;
	const gap = Math.max(1, Math.round(dpr));
	const x0 = METER_LANE * dpr;
	const bars: [number, number][] = [
		[state.left, state.holdL],
		[state.right, state.holdR],
	];
	const gradient = levelGradient(g, top, bottom);
	bars.forEach(([db, holdDb], i) => drawBar(g, { x: x0 + i * (bar + gap), width: bar, top, bottom, pad, clipCap, dpr, y, gradient }, db, holdDb, state.clipped));
	// -6 dB and 0 dB guide hairlines across both bars.
	const totalBarsW = 2 * bar + gap;
	g.fillStyle = 'rgba(255, 255, 255, .28)';
	g.fillRect(x0, Math.round(y(0)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = 'rgba(229, 160, 13, .35)';
	g.fillRect(x0, Math.round(y(-6)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = at.color;
	const xs = x0 + totalBarsW + 2 * dpr;
	for (let db = 0; db >= METER_FLOOR; db -= 12) g.fillRect(xs, Math.round(y(db)), 3 * dpr, dpr);
}

/** One gradient per context and height: a meter's height changes only on a resize. */
const gradients = new WeakMap<CanvasRenderingContext2D, { top: number; bottom: number; gradient: CanvasGradient }>();
function levelGradient(g: CanvasRenderingContext2D, top: number, bottom: number): CanvasGradient {
	const cached = gradients.get(g);
	if (cached && cached.top === top && cached.bottom === bottom) return cached.gradient;
	const gradient = g.createLinearGradient(0, bottom, 0, top);
	gradient.addColorStop(0, '#3fb950');
	gradient.addColorStop(0.74, '#3fb950');
	gradient.addColorStop(0.89, '#e5a00d');
	gradient.addColorStop(1, '#f14c4c');
	gradients.set(g, { top, bottom, gradient });
	return gradient;
}

interface BarPlace {
	x: number;
	width: number;
	top: number;
	bottom: number;
	pad: number;
	clipCap: number;
	dpr: number;
	gradient: CanvasGradient;
	/** The height of a level in dB. */
	y(db: number): number;
}

/** One bar of a meter: its clip LED, its well, the level and the peak-hold tick. */
function drawBar(g: CanvasRenderingContext2D, at: BarPlace, db: number, holdDb: number, clipped: boolean): void {
	const { x, width: bar, top, bottom, pad, clipCap, dpr, y } = at;
	// Recessed clip LED cap at top of each stereo bar.
	g.fillStyle = clipped ? '#f14c4c' : 'rgba(0, 0, 0, .55)';
	g.fillRect(x, pad, bar, clipCap);
	// Recessed meter well.
	g.fillStyle = 'rgba(0, 0, 0, .48)';
	g.fillRect(x, top, bar, bottom - top);
	if (db > METER_FLOOR) {
		const levelY = y(db);
		g.fillStyle = db > 0 ? '#f14c4c' : at.gradient;
		g.fillRect(x, levelY, bar, bottom - levelY);
	}
	// Subtle 1px segmented LED gaps across the active bar.
	g.fillStyle = 'rgba(0, 0, 0, .38)';
	const segStep = Math.max(3, Math.round(4 * dpr));
	for (let sy = bottom - segStep; sy > top; sy -= segStep) g.fillRect(x, Math.round(sy), bar, Math.max(1, Math.round(dpr)));
	// Crisp 2px floating peak-hold tick inside each channel bar.
	if (holdDb > METER_FLOOR) {
		const hy = Math.max(top, Math.round(y(holdDb)));
		g.fillStyle = holdDb > 0 ? '#f14c4c' : holdDb > -6 ? '#e5a00d' : '#b7f5be';
		g.fillRect(x, hy, bar, Math.max(2, Math.round(2 * dpr)));
	}
}

/** The numbers of the meter's scale as text, at the heights of the ticks drawMeter draws. */
function meterScale(): HTMLElement {
	const scale = el('div', 'meter-scale');
	for (let db = 0; db >= METER_FLOOR; db -= 12) {
		const label = scale.appendChild(el('span', '', String(-db)));
		label.style.top = `calc(${METER_PAD}px + (100% - ${2 * METER_PAD}px) * ${db / METER_FLOOR})`;
	}
	return scale;
}
