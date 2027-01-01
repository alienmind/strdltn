// The rows beside the virtual Push: on one side the level of each part, which a hand drags sideways and a tap picks, and on the other
// the sound of its last seconds. Rows lie on their side, so a name is read and every part has one.
import { emptyMeter, feedMeter, type MeterState } from '../shared/meter.ts';
import { dragged, lit, type SidePart, type SidePeaks } from '../shared/surfaceSides.ts';
import { cssContext, fitCanvas } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';

/** The peaks a row keeps, about 20 a second. */
const KEPT = 160;
/** A stopped engine sends no peaks: after this long the bars fall, as often as peaks come. */
const SILENT_MS = 250;
const FALL_MS = 50;
/** A press that moves less is a tap. */
const SLACK = 4;

export interface SideHand {
	level(column: number, value: number): void;
	pick(column: number): void;
}

interface Row {
	level: HTMLElement;
	name: HTMLElement;
	sound: HTMLElement;
	canvas: HTMLCanvasElement;
	part: SidePart;
	held: boolean;
	meter: MeterState;
	past: number[];
}

const shownOf = ({ left, right }: MeterState): number => lit(Math.max(left, right));

const MASTER: SidePart = { name: 'Master' };

export class Sides {
	readonly levels = el('div', 'push-side push-levels');
	readonly sounds = el('div', 'push-side push-sounds');
	/** The whole mix first, then the parts in their order. */
	private rows: Row[] = [];
	private frame = 0;
	private silent?: ReturnType<typeof setTimeout>;

	constructor(private readonly hand: SideHand) {
		this.parts([]);
		this.levels.addEventListener('scroll', () => (this.sounds.scrollTop = this.levels.scrollTop));
		this.sounds.addEventListener('scroll', () => (this.levels.scrollTop = this.sounds.scrollTop));
		new ResizeObserver(() => this.schedule()).observe(this.sounds);
	}

	parts(parts: readonly SidePart[]): void {
		const all = [MASTER, ...parts];
		while (this.rows.length > all.length) {
			const row = this.rows.pop();
			row?.level.remove();
			row?.sound.remove();
		}
		all.forEach((part, i) => this.fill((this.rows[i] ??= this.row(i - 1)), part));
		this.schedule();
	}

	peaks({ parts, master }: SidePeaks): void {
		const now = performance.now();
		this.rows.forEach((row, i) => {
			const peak = i ? (parts[i - 1] ?? null) : master;
			feedMeter(row.meter, [peak, peak], now);
			row.past.push(lit(peak));
			if (row.past.length > KEPT) row.past.shift();
		});
		this.schedule();
		this.fallIn(SILENT_MS);
	}

	private fallIn(ms: number): void {
		clearTimeout(this.silent);
		this.silent = setTimeout(() => {
			const now = performance.now();
			for (const { meter } of this.rows) feedMeter(meter, [null, null], now);
			this.schedule();
			if (this.rows.some(({ meter }) => shownOf(meter) > 0)) this.fallIn(FALL_MS);
		}, ms);
	}

	private row(column: number): Row {
		const level = this.levels.appendChild(el('div', 'side-row'));
		const name = level.appendChild(el('span', 'side-name'));
		level.appendChild(el('div', 'side-bar')).append(el('div', 'side-lit'), el('div', 'side-thumb'));
		const sound = this.sounds.appendChild(el('div', 'side-row'));
		const row: Row = { level, name, sound, canvas: sound.appendChild(el('canvas')), part: MASTER, held: false, meter: emptyMeter(), past: [] };
		if (column >= 0) {
			this.drags(row, column);
			sound.addEventListener('click', () => this.hand.pick(column));
		} else for (const node of [level, sound]) node.classList.add('master');
		return row;
	}

	private fill(row: Row, part: SidePart): void {
		// Another song, or a part that came between: what was heard was another one's.
		if (row.part.name !== part.name) Object.assign(row, { meter: emptyMeter(), past: [] });
		row.part = row.held && row.part.level && part.level ? { ...part, level: { ...part.level, value: row.part.level.value } } : part;
		row.name.textContent = part.name;
		for (const node of [row.level, row.sound]) {
			node.classList.toggle('muted', !!part.muted);
			node.classList.toggle('picked', !!part.picked);
			if (part.color) node.style.setProperty('--part', part.color);
			else node.style.removeProperty('--part');
		}
		row.level.classList.toggle('fixed', !part.level);
		this.thumb(row);
	}

	private thumb({ level, part }: Row): void {
		const at = part.level ? (part.level.value - part.level.min) / (part.level.max - part.level.min || 1) : 0;
		level.style.setProperty('--at', String(Math.max(0, Math.min(1, at))));
	}

	private drags(row: Row, column: number): void {
		const { level } = row;
		level.addEventListener('pointerdown', (start) => {
			const from = row.part.level;
			let moved = false;
			row.held = true;
			level.setPointerCapture(start.pointerId);
			const move = (event: PointerEvent) => {
				if (event.pointerId !== start.pointerId) return;
				moved ||= Math.abs(event.clientX - start.clientX) > SLACK;
				if (!moved || !from) return;
				const value = dragged(from, (event.clientX - start.clientX) / level.clientWidth);
				row.part = { ...row.part, level: { ...from, value } };
				this.thumb(row);
				this.hand.level(column, value);
			};
			const end = (event: PointerEvent) => {
				if (event.pointerId !== start.pointerId) return;
				row.held = false;
				level.removeEventListener('pointermove', move);
				level.removeEventListener('pointerup', end);
				level.removeEventListener('pointercancel', end);
				if (!moved && event.type === 'pointerup') this.hand.pick(column);
			};
			level.addEventListener('pointermove', move);
			level.addEventListener('pointerup', end);
			level.addEventListener('pointercancel', end);
		});
	}

	private schedule(): void {
		this.frame ||= requestAnimationFrame(() => {
			this.frame = 0;
			// Read all the sizes before the first write: a read after one makes the browser lay the page out again.
			const sizes = this.rows.map(({ canvas }) => [canvas.clientWidth, canvas.clientHeight, getComputedStyle(canvas).color] as const);
			this.rows.forEach((row, i) => {
				const [width, height, color] = sizes[i] ?? [0, 0, ''];
				row.level.style.setProperty('--lit', shownOf(row.meter).toFixed(3));
				if (width && height) drawPast(row.canvas, row.past, width, height, color);
			});
		});
	}
}

/** The newest at the left, beside the Push, and the older ones away from it. */
function drawPast(canvas: HTMLCanvasElement, past: readonly number[], width: number, height: number, color: string): void {
	fitCanvas(canvas, width, height);
	const context = cssContext(canvas);
	context.clearRect(0, 0, width, height);
	context.fillStyle = color;
	const step = width / KEPT;
	past.forEach((level, i) => {
		const age = past.length - 1 - i;
		const tall = Math.max(1, level * level * (height - 6));
		context.globalAlpha = 1 - 0.75 * (age / KEPT);
		context.fillRect(age * step, (height - tall) / 2, Math.max(1, step * 0.7), tall);
	});
	context.globalAlpha = 1;
}
