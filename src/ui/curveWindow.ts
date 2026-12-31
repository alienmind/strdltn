// The curve window: a list of values over time drawn as a row of bars, one for each bar of the song or each step of a bar. The
// hand paints them, as the velocities of a drum row. The Rack opens it from `<>` under a knob, the code from a right click. The
// page that opens it writes the text. See "Curve window" in doc/ARCHITECTURE.md.
import { drawLine, drawnValue, MAX_CELLS, nextLength, resizeCurve, STEP_CELLS, topOf, type ValueCurve, writeCurve } from '../shared/valueCurve.ts';
import { cssContext, fitCanvas, roundRect } from './canvas.ts';
import { el } from './dom.ts';
import { moveByHand } from './numberHand.ts';
import { closePopover, openPopover } from './popover.ts';
import './popover.css';
import './curveWindow.css';

export interface CurveTarget {
	/** "Gain of growl". */
	title: string;
	curve: ValueCurve;
	/** What the call takes. */
	min: number;
	max: number;
	/** Whole numbers, or steps of this size. */
	step?: number;
	/** The song's sections in bars: their names stand over a curve that is as long as the song. */
	sections: readonly { label: string; start: number; cycles: number }[];
	color?: string;
	/** The mini-notation after a stroke, a key or a change of the length. False: it could not be written, so the window closes. */
	change(text: string): boolean | void;
}

/** Room over the bars for the names of the sections, and under them for the numbers of the bars. */
const HEAD = 16;
const FOOT = 14;
/** The left column, for the values of the scale. */
const SCALE = 38;

interface Cell {
	cell: number;
	value: number;
}

class CurveWindow {
	private readonly root = el('div', 'popover curve-window');
	private readonly canvas = el('canvas', 'curve-bars');
	private readonly readout = el('span', 'curve-readout');
	private readonly count = el('input', 'num');
	private readonly code = el('code', 'curve-code');
	private readonly units = new Map<ValueCurve['unit'], HTMLButtonElement>();
	/** The curve of the unit not shown, so a look at the other one loses nothing. */
	private readonly other = new Map<ValueCurve['unit'], ValueCurve>();
	private readonly resized = new ResizeObserver(() => this.draw());
	private curve: ValueCurve;
	private written: string;
	private top: number;
	private picked = 0;

	constructor(private readonly target: CurveTarget) {
		this.curve = target.curve;
		this.written = writeCurve(target.curve);
		this.top = topOf(target.curve.cells, target.max);
		if (target.color) this.root.style.setProperty('--curve-color', target.color);
		this.root.setAttribute('role', 'dialog');
		this.root.setAttribute('aria-label', target.title);
		this.root.append(this.header(), this.canvas, this.code);
		this.canvas.tabIndex = 0;
		this.canvas.title = 'Draw the values with the mouse, with Shift one level. Left and Right pick a bar, Up and Down change it, Shift for fine steps';
		this.canvas.addEventListener('pointerdown', (event) => this.stroke(event));
		this.canvas.addEventListener('keydown', (event) => this.key(event));
	}

	open(): void {
		const before = document.activeElement;
		openPopover(this.root, () => {
			this.resized.disconnect();
			// The keys go on where they went before: Tab in the code still shows the next view. By its tag: on the web `document.body` is the view's own box.
			if (before instanceof HTMLElement && before.isConnected && document.activeElement?.tagName === 'BODY') before.focus({ preventScroll: true });
		});
		const { width, height } = this.root.getBoundingClientRect();
		this.root.style.left = `${Math.max(4, (window.innerWidth - width) / 2)}px`;
		this.root.style.top = `${Math.max(4, (window.innerHeight - height) / 2)}px`;
		this.resized.observe(this.canvas);
		this.canvas.focus({ preventScroll: true });
		this.show();
	}

	private header(): HTMLElement {
		const head = el('div', 'curve-head');
		head.appendChild(el('span', 'pop-title', this.target.title));
		head.appendChild(this.readout);
		for (const [unit, label, title] of [['bar', 'Per bar', '<a b>: one value for each bar of the song'], ['step', 'Per step', 'a b: the values share one bar, and every bar plays them again']] as const) {
			const button = head.appendChild(el('button', 'pill', label));
			button.title = title;
			button.addEventListener('click', () => this.turnTo(unit));
			this.units.set(unit, button);
		}
		const button = (label: string, title: string, run: () => void) => {
			const node = el('button', 'tool', label);
			node.title = title;
			node.addEventListener('click', run);
			return node;
		};
		this.count.type = 'number';
		this.count.min = '1';
		this.count.max = String(MAX_CELLS);
		this.count.title = 'How many values. More bars go on at the last value';
		this.count.addEventListener('change', () => this.resize(Number(this.count.value)));
		moveByHand(this.count, (count) => this.resize(nextLength(this.curve, count)));
		head.append(button('-', 'Shorter', () => this.resize(nextLength(this.curve, -1))), this.count, button('+', 'Longer', () => this.resize(nextLength(this.curve, 1))));
		head.appendChild(button('Close', 'Close (Escape)', () => void closePopover()));
		return head;
	}

	private turnTo(unit: ValueCurve['unit']): void {
		if (unit === this.curve.unit) return;
		this.other.set(this.curve.unit, this.curve);
		const length = unit === 'bar' ? this.songBars() : (STEP_CELLS[2] ?? 1);
		this.commit(this.other.get(unit) ?? { unit, cells: new Array<number>(length).fill(this.curve.cells[0] ?? 0) });
	}

	private songBars(): number {
		const last = this.target.sections.at(-1);
		return Math.max(1, Math.min(MAX_CELLS, last ? Math.ceil(last.start + last.cycles) : 1));
	}

	private resize(length: number): void {
		if (Number.isFinite(length)) this.commit(resizeCurve(this.curve, length));
		this.show();
	}

	/** The curve as it is from now on, written in the song when it is another one. */
	private commit(curve: ValueCurve): void {
		this.curve = curve;
		this.picked = Math.min(this.picked, curve.cells.length - 1);
		// It only grows: a scale that shrinks under the hand would move every bar.
		this.top = Math.max(this.top, topOf(curve.cells, this.target.max));
		const text = writeCurve(curve);
		if (text !== this.written) {
			this.written = text;
			if (this.target.change(text) === false) return void closePopover();
		}
		this.show();
	}

	private get bottom(): number {
		return this.target.min < 0 ? Math.max(this.target.min, -this.top) : 0;
	}

	/** What a hand at `value` writes: inside what the call takes, on its steps. */
	private fit(value: number): number {
		const { min, max, step } = this.target;
		const high = Math.max(max, ...this.target.curve.cells);
		const drawn = drawnValue(step && step >= 1 ? Math.round(value / step) * step : value, this.top);
		return Math.max(Math.min(min, ...this.target.curve.cells), Math.min(high, drawn));
	}

	private at(event: PointerEvent): Cell {
		const box = this.canvas.getBoundingClientRect();
		const { length } = this.curve.cells;
		const cell = Math.floor(((event.clientX - box.left - SCALE) / Math.max(1, box.width - SCALE)) * length);
		const part = 1 - (event.clientY - box.top - HEAD) / Math.max(1, box.height - HEAD - FOOT);
		return { cell: Math.max(0, Math.min(length - 1, cell)), value: this.bottom + Math.max(0, Math.min(1, part)) * (this.top - this.bottom) };
	}

	/** One stroke of the hand is one change of the song, written when it lets go. */
	private stroke(event: PointerEvent): void {
		if (event.button !== 0) return;
		this.canvas.setPointerCapture(event.pointerId);
		const hand = new AbortController();
		let last = this.at(event);
		const first = last;
		const draw = (to: Cell) => {
			this.curve = { ...this.curve, cells: drawLine(this.curve.cells, last, to).map((value, i) => (between(i, last.cell, to.cell) ? this.fit(value) : value)) };
			last = to;
			this.picked = to.cell;
			this.show();
		};
		draw(last);
		const { signal } = hand;
		this.canvas.addEventListener('pointermove', (move) => draw({ ...this.at(move), ...(move.shiftKey ? { value: first.value } : {}) }), { signal });
		for (const end of ['pointerup', 'pointercancel'] as const) {
			this.canvas.addEventListener(end, () => (hand.abort(), this.commit(this.curve)), { signal });
		}
	}

	private key(event: KeyboardEvent): void {
		const side = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		const way = event.key === 'ArrowDown' ? -1 : event.key === 'ArrowUp' ? 1 : 0;
		if (!side && !way) return;
		event.preventDefault();
		event.stopPropagation();
		if (side) {
			this.picked = Math.max(0, Math.min(this.curve.cells.length - 1, this.picked + side));
			return this.show();
		}
		const { step } = this.target;
		const size = step && step >= 1 ? step : this.top / (event.shiftKey ? 100 : 20);
		const cells = this.curve.cells.map((value, i) => (i === this.picked ? this.fit(value + way * size) : value));
		this.commit({ ...this.curve, cells });
	}

	private show(): void {
		const { unit, cells } = this.curve;
		for (const [name, button] of this.units) button.classList.toggle('on', name === unit);
		this.count.value = String(cells.length);
		this.readout.textContent = `${unit === 'bar' ? 'Bar' : 'Step'} ${this.picked + 1}: ${cells[this.picked]}`;
		this.code.textContent = `"${writeCurve(this.curve)}"`;
		this.draw();
	}

	private draw(): void {
		const { clientWidth: width, clientHeight: height } = this.canvas;
		if (!width || !height) return;
		fitCanvas(this.canvas, width, height);
		this.canvas.dataset.top = String(this.top);
		const g = cssContext(this.canvas);
		g.clearRect(0, 0, width, height);
		const style = getComputedStyle(this.canvas);
		const color = (name: string) => style.getPropertyValue(name).trim();
		g.font = `10px ${style.fontFamily}`;
		const box = { width: width - SCALE, height: height - HEAD - FOOT };
		const y = (value: number) => HEAD + box.height * (1 - (value - this.bottom) / (this.top - this.bottom));
		this.drawScale(g, width, y, { line: color('--curve-line'), text: color('--curve-text') });
		this.drawSections(g, box.width, height, { line: color('--curve-line-strong'), text: color('--curve-text') });
		this.drawCells(g, box.width, height, y, { bar: color('--curve-color'), empty: color('--curve-empty'), pick: color('--curve-pick'), text: color('--curve-text') });
	}

	private drawScale(g: CanvasRenderingContext2D, width: number, y: (value: number) => number, colors: { line: string; text: string }): void {
		g.textAlign = 'right';
		g.textBaseline = 'middle';
		for (let i = 0; i <= 4; i++) {
			const value = this.bottom + ((this.top - this.bottom) * i) / 4;
			g.fillStyle = colors.line;
			g.fillRect(SCALE, Math.round(y(value)), width - SCALE, 1);
			g.fillStyle = colors.text;
			g.fillText(String(Number(value.toPrecision(3))), SCALE - 5, y(value));
		}
	}

	private drawSections(g: CanvasRenderingContext2D, width: number, height: number, colors: { line: string; text: string }): void {
		const { unit, cells } = this.curve;
		// A shorter list starts again inside the song: a name over it would be wrong the second time.
		if (unit !== 'bar' || cells.length < this.songBars() || this.target.sections.length < 2) return;
		g.textAlign = 'left';
		g.textBaseline = 'middle';
		for (const { label, start, cycles } of this.target.sections) {
			const x = SCALE + (start / cells.length) * width;
			g.fillStyle = colors.line;
			g.fillRect(Math.round(x), 0, 1, height - FOOT);
			g.save();
			g.beginPath();
			g.rect(x, 0, (cycles / cells.length) * width - 2, HEAD);
			g.clip();
			g.fillStyle = colors.text;
			g.fillText(label, x + 4, HEAD / 2);
			g.restore();
		}
	}

	private drawCells(g: CanvasRenderingContext2D, width: number, height: number, y: (value: number) => number, colors: { bar: string; empty: string; pick: string; text: string }): void {
		const { cells } = this.curve;
		const wide = width / cells.length;
		const gap = wide > 6 ? 2 : wide > 3 ? 1 : 0;
		// A number under every bar needs room; else every 4th, 8th, 16th...
		let every = 1;
		while (every * wide < 22) every *= every === 1 ? 4 : 2;
		g.textAlign = 'left';
		g.textBaseline = 'middle';
		cells.forEach((value, i) => {
			const x = SCALE + i * wide;
			const [from, to] = [y(Math.max(0, value)), y(Math.min(0, value))];
			g.fillStyle = colors.empty;
			g.fillRect(x + gap / 2, HEAD, wide - gap, height - HEAD - FOOT);
			g.fillStyle = colors.bar;
			g.fillRect(x + gap / 2, from, wide - gap, Math.max(1, to - from));
			if (i % every === 0) {
				g.fillStyle = colors.text;
				g.fillText(String(i + 1), x + 1, height - FOOT / 2);
			}
		});
		g.strokeStyle = colors.pick;
		g.lineWidth = 1.5;
		roundRect(g, SCALE + this.picked * wide, HEAD, Math.max(3, wide), height - HEAD - FOOT, 2);
		g.stroke();
	}
}

const between = (i: number, a: number, b: number): boolean => i >= Math.min(a, b) && i <= Math.max(a, b);

export function openCurve(target: CurveTarget): void {
	new CurveWindow(target).open();
}
