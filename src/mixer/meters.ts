// The level meters of the Mixer. As Live's: two bars, left and right, on a scale from 0 down to 60 dB, behind the gain
// fader, and above them the highest peak so far ("-Inf" before any sound, orange above 0 dB, where it clips at the
// speakers). A click on it starts the peak again. The engine sends each chain's peak of the last 50 ms in dBFS with the
// levels (`ScopeFrame.peak`, see "Level meters" in doc/ARCHITECTURE.md); `@master` is the whole mix.
//
// The peaks come about 20 times a second. The meters are drawn at most once per animation frame, and only those whose
// picture changed (`meterPicture`). The size of each canvas comes from a ResizeObserver, never read while drawing: a
// read of the layout after the page wrote to the DOM forces a layout.
import { clearHold, emptyMeter, feedMeter, holdText, METER_FLOOR, meterPicture, type MeterState } from '../shared/meter.ts';
import type { ScopeFrame } from '../shared/protocol.ts';
import { fitCanvas, pixelRatio, themeColors } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';

/** Space above 0 dB and below -60 dB in the well, in CSS pixels: where the fader's thumb can still reach. */
const METER_PAD = 7;
/** The width of the fader's lane at the left of the meter, in CSS pixels. Matches `.meter-well input` in mixer.css. */
const METER_LANE = 13;

/** The colors of a meter, each from a `.probe-meter-<name>` rule of mixer.css. */
const PROBES = ['meter-tick', 'meter-level', 'meter-warm', 'meter-hot', 'meter-cap', 'meter-well', 'meter-segment', 'meter-zero', 'meter-six', 'meter-hold'] as const;
type MeterColors = Record<(typeof PROBES)[number], string>;

interface MeterCanvas {
	key: string;
	/** CSS pixels, 0 until the observer measured it. */
	width: number;
	height: number;
	/** What it shows now: the same picture is not drawn again. Empty after a resize or a theme change. */
	picture: string;
}

export class Meters {
	private readonly states = new Map<string, MeterState>();
	private readonly canvases = new Map<HTMLCanvasElement, MeterCanvas>();
	/** Each peak number and the text it shows, so an unchanged number is not written again. */
	private readonly holds = new Map<HTMLElement, string>();
	private frame = 0;
	private readonly colors = themeColors(PROBES, document.body, () => this.invalidate());
	private readonly resize = new ResizeObserver((entries) => {
		for (const entry of entries) {
			if (!(entry.target instanceof HTMLCanvasElement)) continue;
			const drawn = this.canvases.get(entry.target);
			if (!drawn) continue;
			drawn.width = entry.contentRect.width;
			drawn.height = entry.contentRect.height;
			drawn.picture = '';
		}
		this.schedule();
	});

	/** `chainOf` is the index of a part by its label, -1 when the Mixer shows no such part. */
	constructor(private readonly chainOf: (label: string) => number) {}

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
		this.schedule();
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
		this.canvases.set(canvas, { key, width: 0, height: 0, picture: '' });
		this.resize.observe(canvas);
		well.appendChild(meterScale());
		if (input) {
			input.replaceWith(well);
			well.appendChild(input);
		} else box.appendChild(well);
		const hold = this.peakHold(key);
		const top = box.querySelector(':scope > .top');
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

	/** The theme changed: every meter is drawn again in its new colors. */
	private invalidate(): void {
		for (const drawn of this.canvases.values()) drawn.picture = '';
		this.schedule();
	}

	private schedule(): void {
		if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
	}

	private draw(): void {
		this.frame = 0;
		this.drawCanvases();
		this.writeHolds();
	}

	/** Draws the meters whose picture changed. Forgets the ones a redraw of the strips took out. */
	private drawCanvases(): void {
		for (const [canvas, drawn] of this.canvases) {
			if (!canvas.isConnected) {
				this.resize.unobserve(canvas);
				this.canvases.delete(canvas);
				continue;
			}
			const state = this.state(drawn.key);
			const picture = meterPicture(state);
			if (picture === drawn.picture || !drawn.width || !drawn.height) continue;
			drawn.picture = picture;
			fitCanvas(canvas, drawn.width, drawn.height);
			const g = canvas.getContext('2d');
			if (g) drawMeter(g, { master: drawn.key === 'master', colors: this.colors.current }, state);
		}
	}

	/** Writes the peak numbers that changed. */
	private writeHolds(): void {
		for (const [hold, shown] of this.holds) {
			if (!hold.isConnected) {
				this.holds.delete(hold);
				continue;
			}
			const state = this.state(hold.dataset.meter ?? '');
			const text = holdText(state);
			if (text !== shown) {
				this.holds.set(hold, text);
				hold.textContent = text;
			}
			if (hold.classList.contains('over') !== state.clipped) hold.classList.toggle('over', state.clipped);
		}
	}
}

interface MeterLook {
	master: boolean;
	colors: MeterColors;
}

/** One meter in store pixels: both bars, the 0 and -6 dB hairlines, and the ticks of the scale. */
function drawMeter(g: CanvasRenderingContext2D, look: MeterLook, state: MeterState): void {
	const { width, height } = g.canvas;
	const dpr = pixelRatio();
	const { colors } = look;
	g.clearRect(0, 0, width, height);
	const pad = METER_PAD * dpr;
	const clipCap = 3 * dpr;
	const top = pad + clipCap + dpr;
	const bottom = height - pad;
	const y = (db: number) => top + (Math.min(0, Math.max(METER_FLOOR, db)) / METER_FLOOR) * (bottom - top);
	const bar = (look.master ? 7 : 5) * dpr;
	const gap = Math.max(1, Math.round(dpr));
	const x0 = METER_LANE * dpr;
	const bars: [number, number][] = [
		[state.left, state.holdL],
		[state.right, state.holdR],
	];
	const gradient = g.createLinearGradient(0, bottom, 0, top);
	gradient.addColorStop(0, colors['meter-level']);
	gradient.addColorStop(0.74, colors['meter-level']);
	gradient.addColorStop(0.89, colors['meter-warm']);
	gradient.addColorStop(1, colors['meter-hot']);
	bars.forEach(([db, holdDb], i) => drawBar(g, { x: x0 + i * (bar + gap), width: bar, top, bottom, pad, clipCap, dpr, y, gradient, colors }, db, holdDb, state.clipped));
	// -6 dB and 0 dB guide hairlines across both bars.
	const totalBarsW = 2 * bar + gap;
	g.fillStyle = colors['meter-zero'];
	g.fillRect(x0, Math.round(y(0)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = colors['meter-six'];
	g.fillRect(x0, Math.round(y(-6)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = colors['meter-tick'];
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
	gradient: CanvasGradient;
	colors: MeterColors;
	/** The height of a level in dB. */
	y(db: number): number;
}

/** One bar of a meter: its clip LED, its well, the level and the peak-hold tick. */
function drawBar(g: CanvasRenderingContext2D, at: BarPlace, db: number, holdDb: number, clipped: boolean): void {
	const { x, width: bar, top, bottom, pad, clipCap, dpr, y, colors } = at;
	// Recessed clip LED cap at top of each stereo bar.
	g.fillStyle = clipped ? colors['meter-hot'] : colors['meter-cap'];
	g.fillRect(x, pad, bar, clipCap);
	// Recessed meter well.
	g.fillStyle = colors['meter-well'];
	g.fillRect(x, top, bar, bottom - top);
	if (db > METER_FLOOR) {
		const levelY = y(db);
		g.fillStyle = db > 0 ? colors['meter-hot'] : at.gradient;
		g.fillRect(x, levelY, bar, bottom - levelY);
	}
	// Subtle 1px segmented LED gaps across the active bar.
	g.fillStyle = colors['meter-segment'];
	const segStep = Math.max(3, Math.round(4 * dpr));
	for (let sy = bottom - segStep; sy > top; sy -= segStep) g.fillRect(x, Math.round(sy), bar, Math.max(1, Math.round(dpr)));
	// Crisp 2px floating peak-hold tick inside each channel bar.
	if (holdDb > METER_FLOOR) {
		const hy = Math.max(top, Math.round(y(holdDb)));
		g.fillStyle = holdDb > 0 ? colors['meter-hot'] : holdDb > -6 ? colors['meter-warm'] : colors['meter-hold'];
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
