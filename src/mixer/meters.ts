// The level meters of the Mixer. As Live's: two bars, left and right, on a scale from 0 down to 60 dB, behind the gain
// fader, and above them the highest peak so far ("-Inf" before any sound, orange above 0 dB, where it clips at the
// speakers). A click on it starts the peak again. The engine sends each chain's peak of the last 50 ms in dBFS with the
// levels (`ScopeFrame.peak`, see "Level meters" in doc/ARCHITECTURE.md); `@master` is the whole mix.
import { clearHold, emptyMeter, feedMeter, METER_FLOOR, type MeterState } from '../shared/meter.ts';
import type { ScopeFrame } from '../shared/protocol.ts';
import { el } from '../ui/dom.ts';

/** Space above 0 dB and below -60 dB in the well, in CSS pixels: where the fader's thumb can still reach. */
const METER_PAD = 7;
/** The width of the fader's lane at the left of the meter, in CSS pixels. Matches `.meter-well input` in mixer.css. */
const METER_LANE = 13;

export class Meters {
	private readonly states = new Map<string, MeterState>();
	/** A meter whose well changes size (the panel grows, a strip unfolds) is drawn again at once. */
	private readonly resize = new ResizeObserver(() => this.draw());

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

	feed(frames: ScopeFrame[]): void {
		const now = performance.now();
		for (const frame of frames) {
			if (!frame.peak) continue;
			const key = frame.chain === '@master' ? 'master' : String(this.chainOf(frame.chain));
			if (key === '-1') continue;
			feedMeter(this.state(key), frame.peak, now);
		}
		this.draw();
	}

	/** The song stopped: the bars drop, the peak numbers stay. */
	silence(): void {
		for (const state of this.states.values()) state.left = state.right = -Infinity;
		this.draw();
	}

	/** Turns a fader box into a metered one: the meter in a well behind the fader, the peak above. */
	add(box: HTMLElement, key: string): void {
		box.classList.add('metered');
		const input = box.querySelector('input');
		const well = el('div', 'meter-well');
		const canvas = well.appendChild(el('canvas', 'meter'));
		canvas.dataset.meter = key;
		well.appendChild(meterScale());
		this.resize.observe(well);
		if (input) {
			input.replaceWith(well);
			well.appendChild(input);
		} else box.appendChild(well);
		const top = box.querySelector(':scope > .top');
		if (top) top.replaceWith(this.peakHold(key));
		else box.insertBefore(this.peakHold(key), well);
		requestAnimationFrame(() => this.draw());
	}

	private peakHold(key: string): HTMLElement {
		const hold = el('button', 'peakhold', '-Inf');
		hold.dataset.meter = key;
		hold.title = 'Peak: the highest level of the last 3 seconds, in dB below full scale. Orange: it went above 0 and clipped. Click to clear';
		hold.addEventListener('click', () => {
			clearHold(this.state(key));
			this.draw();
		});
		return hold;
	}

	draw(): void {
		for (const canvas of this.strips.querySelectorAll<HTMLCanvasElement>('canvas.meter')) drawMeter(canvas, this.state(canvas.dataset.meter ?? ''));
		for (const hold of this.strips.querySelectorAll<HTMLElement>('.peakhold')) {
			const state = this.state(hold.dataset.meter ?? '');
			hold.textContent = Number.isFinite(state.hold) ? state.hold.toFixed(2) : '-Inf';
			hold.classList.toggle('over', state.clipped);
		}
	}
}

function drawMeter(canvas: HTMLCanvasElement, state: MeterState): void {
	if (!canvas.isConnected) return;
	const dpr = devicePixelRatio;
	const width = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr)));
	const height = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr)));
	const g = canvas.getContext('2d');
	if (!g) return;
	g.clearRect(0, 0, width, height);
	const style = getComputedStyle(canvas);
	const pad = METER_PAD * dpr;
	const clipCap = 3 * dpr;
	const top = pad + clipCap + dpr;
	const bottom = height - pad;
	const y = (db: number) => top + (Math.min(0, Math.max(METER_FLOOR, db)) / METER_FLOOR) * (bottom - top);
	const bar = (canvas.dataset.meter === 'master' ? 7 : 5) * dpr;
	const gap = Math.max(1, Math.round(dpr));
	const x0 = METER_LANE * dpr;
	const bars: [number, number][] = [
		[state.left, state.holdL],
		[state.right, state.holdR],
	];
	bars.forEach(([db, holdDb], i) => drawBar(g, { x: x0 + i * (bar + gap), width: bar, top, bottom, pad, clipCap, dpr, y }, db, holdDb, state.clipped));
	// -6 dB and 0 dB guide hairlines across both bars.
	const totalBarsW = 2 * bar + gap;
	g.fillStyle = 'rgba(255, 255, 255, .28)';
	g.fillRect(x0, Math.round(y(0)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = 'rgba(229, 160, 13, .35)';
	g.fillRect(x0, Math.round(y(-6)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = style.color;
	const xs = x0 + totalBarsW + 2 * dpr;
	for (let db = 0; db >= METER_FLOOR; db -= 12) g.fillRect(xs, Math.round(y(db)), 3 * dpr, dpr);
}

interface BarPlace {
	x: number;
	width: number;
	top: number;
	bottom: number;
	pad: number;
	clipCap: number;
	dpr: number;
	/** The height of a level in dB. */
	y(db: number): number;
}

/** One bar of a meter: its clip LED, its well, the level and the peak-hold tick. */
function drawBar(g: CanvasRenderingContext2D, at: BarPlace, db: number, holdDb: number, clipped: boolean): void {
	const { x, width: bar, top, bottom, pad, clipCap, dpr, y } = at;
	const gradient = g.createLinearGradient(0, bottom, 0, top);
	gradient.addColorStop(0, '#3fb950');
	gradient.addColorStop(0.74, '#3fb950');
	gradient.addColorStop(0.89, '#e5a00d');
	gradient.addColorStop(1, '#f14c4c');
	// Recessed clip LED cap at top of each stereo bar.
	g.fillStyle = clipped ? '#f14c4c' : 'rgba(0, 0, 0, .55)';
	g.fillRect(x, pad, bar, clipCap);
	// Recessed meter well.
	g.fillStyle = 'rgba(0, 0, 0, .48)';
	g.fillRect(x, top, bar, bottom - top);
	if (db > METER_FLOOR) {
		const levelY = y(db);
		g.fillStyle = db > 0 ? '#f14c4c' : gradient;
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
