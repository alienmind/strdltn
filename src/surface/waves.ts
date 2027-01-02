// The sound of the last seconds of every part, a row each, with the whole mix first. A view of the page beside the virtual Push: it lends
// the place. A tap on a row picks the part.
import { lit, places, type WavePart, type WavePeaks } from '../shared/surfaceWaves.ts';
import { cssContext, fitCanvas } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';

/** The peaks a row keeps, about 20 a second. */
const KEPT = 160;
const MASTER: WavePart = { name: 'Master' };

interface Row {
	root: HTMLElement;
	name: HTMLElement;
	canvas: HTMLCanvasElement;
	part: WavePart;
	past: number[];
}

export class Waves {
	readonly root = el('div', 'waves');
	private rows: Row[] = [];
	private frame = 0;

	constructor(private readonly pick: (column: number) => void) {
		this.parts([]);
		new ResizeObserver(() => this.schedule()).observe(this.root);
	}

	parts(parts: readonly WavePart[]): void {
		const all = [MASTER, ...parts];
		while (this.rows.length > all.length) this.rows.pop()?.root.remove();
		all.forEach((part, i) => this.fill((this.rows[i] ??= this.row(i - 1)), part));
		this.schedule();
	}

	peaks({ parts, master }: WavePeaks): void {
		this.rows.forEach((row, i) => {
			row.past.push(lit(i ? parts[i - 1] : master));
			if (row.past.length > KEPT) row.past.shift();
		});
		this.schedule();
	}

	private row(column: number): Row {
		const root = this.root.appendChild(el(column < 0 ? 'div' : 'button', 'wave-row'));
		const name = root.appendChild(el('span', 'wave-name'));
		if (column >= 0) root.addEventListener('click', () => this.pick(column));
		return { root, name, canvas: root.appendChild(el('canvas')), part: MASTER, past: [] };
	}

	private fill(row: Row, part: WavePart): void {
		// Another song, or a part that came between: what was heard was another one's.
		if (row.part.name !== part.name) row.past = [];
		row.part = part;
		row.name.textContent = part.name;
		row.root.classList.toggle('muted', !!part.muted);
		row.root.classList.toggle('picked', !!part.picked);
		if (part.color) row.root.style.setProperty('--part', part.color);
		else row.root.style.removeProperty('--part');
	}

	private schedule(): void {
		this.frame ||= requestAnimationFrame(() => {
			this.frame = 0;
			// Read all the sizes before the first write: a read after one makes the browser lay the page out again.
			const sizes = this.rows.map(({ canvas }) => [canvas.clientWidth, canvas.clientHeight, getComputedStyle(canvas).color] as const);
			this.rows.forEach((row, i) => {
				const [width, height, color] = sizes[i] ?? [0, 0, ''];
				if (width && height) drawPast(row.canvas, row.past, width, height, color);
			});
		});
	}
}

function drawPast(canvas: HTMLCanvasElement, past: readonly number[], width: number, height: number, color: string): void {
	fitCanvas(canvas, width, height);
	const context = cssContext(canvas);
	context.clearRect(0, 0, width, height);
	context.fillStyle = color;
	const step = width / KEPT;
	places(past.length, KEPT).forEach((x, i) => {
		const level = past[i] ?? 0;
		const tall = Math.max(1, level * level * (height - 6));
		context.fillRect(x * width, (height - tall) / 2, Math.max(1, step * 0.7), tall);
	});
}
