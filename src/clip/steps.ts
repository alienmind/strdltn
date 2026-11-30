// The step sequencer of a drum part: one row per sound, a step grid, and an Euclid ring for the selected row. DOM and
// SVG: few cells, and each takes focus and a tooltip. Every change sends the whole new grid to the host, which writes it
// into the song as one undoable edit.
import { euclid } from '../shared/euclid.ts';
import { cycleChance, type Drums, ringOf, ringSizes, setEuclid, setSteps, STEP_COUNTS, toggleStep } from '../shared/steps.ts';
import { el, svgEl } from '../ui/dom.ts';
import { createKnob } from '../ui/knob.ts';
import { type ClipHost, clipPosition, toolButton } from './state.ts';

const RING = 160;
const R = 64;

export class StepSequencer {
	readonly root = el('div', 'seq');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private readonly ringPanel = this.root.appendChild(el('div', 'ring-panel'));
	private readonly ringSvg = this.ringPanel.appendChild(svgEl('svg', { viewBox: `0 0 ${RING} ${RING}`, width: RING, height: RING, class: 'ring' }));
	private readonly knobs = this.ringPanel.appendChild(el('div', 'knobs'));
	private readonly ringPill = this.ringPanel.appendChild(el('span', 'pill', 'Euclid'));
	private needle: SVGLineElement | undefined;
	private drums: Drums | undefined;
	private selectedRow = 0;
	private cells: HTMLElement[][] = [];
	private lastStep = -1;

	constructor(private readonly host: ClipHost) {}

	get steps(): number {
		return this.drums?.steps ?? 16;
	}

	/** For the test report: rows, steps and the hits of the grid. */
	counts(): { rows: number; steps: number; hits: number } {
		const drums = this.drums;
		return { rows: drums?.rows.length ?? 0, steps: drums?.steps ?? 0, hits: drums?.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0) ?? 0 };
	}

	setModel(): void {
		const drums = this.host.state.model?.drums;
		if (!drums) return;
		this.drums = drums;
		this.selectedRow = Math.min(this.selectedRow, Math.max(0, drums.rows.length - 1));
	}

	/** The toolbar's part for drums: the steps a bar. */
	tools(): HTMLElement[] {
		const drums = this.drums;
		const model = this.host.state.model;
		if (!drums || !model) return [];
		return [el('span', 'label', 'Steps'), ...STEP_COUNTS.map((count) => toolButton(String(count), `${count} steps a bar`, count === drums.steps, () => this.commit(setSteps(drums, count)), !model.editable))];
	}

	draw(): void {
		const model = this.host.state.model;
		const drums = this.drums;
		if (!model || !drums) return;
		this.grid.replaceChildren();
		this.grid.style.setProperty('--cell', drums.steps > 16 ? '18px' : '22px');
		this.cells = drums.rows.map((row, r) => this.drawRow(drums, row, r));
		if (!drums.rows.length) this.grid.appendChild(el('div', 'empty', 'No sounds to show.'));
		this.markHits();
		this.drawRing();
		this.lastStep = -1;
	}

	private drawRow(drums: Drums, row: Drums['rows'][number], r: number): HTMLElement[] {
		const model = this.host.state.model;
		const editable = !!model?.editable;
		const bank = model?.bank;
		const line = this.grid.appendChild(el('div', `row${r === this.selectedRow ? ' selected' : ''}`));
		const head = line.appendChild(el('button', 'head'));
		head.appendChild(el('span', 'led'));
		head.appendChild(el('span', 'sound', row.sound));
		if (bank) head.appendChild(el('span', 'bank', bank));
		head.title = `${row.sound}${bank ? ` (${bank})` : ''}: select for the Euclid ring`;
		head.addEventListener('click', () => {
			this.selectedRow = r;
			this.draw();
		});
		const strip = line.appendChild(el('div', 'cells'));
		return row.hits.map((h, s) => {
			const cell = strip.appendChild(el('button', 'cell'));
			if (s % 4 === 0 && s) cell.classList.add('group');
			if (s % Math.max(1, drums.steps / 4) === 0) cell.classList.add('beat');
			if (h > 0) cell.classList.add('on');
			if (h > 0 && h < 1) cell.classList.add('chance');
			cell.style.setProperty('--v', String(h));
			cell.title = `${row.sound} step ${s + 1}${h > 0 ? (h < 1 ? `: plays ${Math.round(h * 100)}% of the time` : ': on') : ''}${editable ? '. Click: on/off, right-click: chance' : ''}`;
			cell.disabled = !editable;
			cell.addEventListener('click', () => this.commit(toggleStep(drums, r, s)));
			cell.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				if (editable) this.commit(cycleChance(drums, r, s));
			});
			return cell;
		});
	}

	/** Steps the recording heard, outlined in the grid. */
	markHits(): void {
		for (const row of this.cells) for (const cell of row) cell.classList.remove('rec');
		for (const hit of this.host.state.record.hits) this.cells[hit.row]?.[hit.step]?.classList.add('rec');
	}

	private commit(next: Drums): void {
		this.drums = next;
		this.host.state.refused = undefined;
		this.host.refreshBar();
		this.draw();
		this.host.post({ type: 'drums', drums: next });
	}

	/** The selected row as dots on a circle, its hits joined by a polygon, and knobs for hits, steps and rotate. */
	private drawRing(): void {
		this.ringSvg.replaceChildren();
		this.knobs.replaceChildren();
		const drums = this.drums;
		const row = drums?.rows[this.selectedRow];
		if (!drums || !row) return;
		const ring = ringOf(drums, this.selectedRow);
		this.ringPill.classList.toggle('on', ring.euclid);
		this.ringPill.title = ring.euclid ? `Written as ${row.sound}(${ring.k},${ring.n}${ring.r ? `,${ring.r}` : ''})` : 'Plain steps: turn a knob to make it an Euclid rhythm';
		// A row that is no Euclid rhythm shows its own hits on the whole grid; the knobs then start from its hit count.
		const plain = !ring.euclid && ring.n === drums.steps && ring.r === 0;
		this.drawRingShape(plain ? row.hits.map((h) => h > 0) : euclid(ring.k, ring.n, ring.r));
		const editable = !!this.host.state.model?.editable;
		const sizes = ringSizes(drums.steps);
		const write = (k: number, n: number, r: number) => this.commit(setEuclid(drums, this.selectedRow, k, n, r));
		this.knobs.append(
			ringKnob('hits', ring.k, range(0, ring.n), (v) => write(v, ring.n, ring.r), editable),
			// Only step counts that divide the grid: `bd(5,12)` cannot be drawn on 16 steps.
			ringKnob('steps', ring.n, sizes.length ? sizes : [drums.steps], (n) => write(Math.min(ring.k, n), n, ring.r % n), editable),
			ringKnob('rotate', ring.r, range(0, Math.max(0, ring.n - 1)), (v) => write(ring.k, ring.n, v), editable),
		);
	}

	private drawRingShape(pattern: boolean[]): void {
		const svg = this.ringSvg;
		const c = RING / 2;
		const points = pattern.map((_, i) => {
			const angle = (i / pattern.length) * Math.PI * 2 - Math.PI / 2;
			return [c + R * Math.cos(angle), c + R * Math.sin(angle)] as const;
		});
		const hits = points.filter((_, i) => pattern[i]);
		if (hits.length > 2) svg.appendChild(svgEl('polygon', { points: hits.map((p) => p.join(',')).join(' '), class: 'ring-shape' }));
		svg.appendChild(svgEl('circle', { cx: c, cy: c, r: R, class: 'ring-track' }));
		svg.appendChild(svgEl('line', { x1: c, y1: c - R - 4, x2: c, y2: c - R - 9, class: 'ring-tick' }));
		points.forEach((p, i) => svg.appendChild(svgEl('circle', { cx: p[0], cy: p[1], r: pattern[i] ? 4.5 : 2.5, class: pattern[i] ? 'ring-hit' : 'ring-dot' })));
		this.needle = svg.appendChild(svgEl('line', { x1: c, y1: c, x2: c, y2: c - R + 8, class: 'ring-needle' }));
		this.needle.style.display = 'none';
	}

	/** The current step lights its column, and the ring's needle points at it. */
	tick(): void {
		const drums = this.drums;
		if (!drums) return;
		const position = clipPosition(this.host.state);
		const stepNow = position === undefined ? -1 : Math.floor(position * drums.steps + 1e-9);
		if (this.needle) {
			this.needle.style.display = position === undefined ? 'none' : '';
			if (position !== undefined) this.needle.setAttribute('transform', `rotate(${position * 360} ${RING / 2} ${RING / 2})`);
		}
		if (stepNow === this.lastStep) return;
		for (const row of this.cells) {
			row[this.lastStep]?.classList.remove('now');
			row[stepNow]?.classList.add('now');
		}
		drums.rows.forEach((row, r) => {
			const led = this.grid.children[r]?.querySelector('.led');
			led?.classList.toggle('lit', stepNow >= 0 && (row.hits[stepNow] ?? 0) > 0);
		});
		this.lastStep = stepNow;
	}
}

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

/** A knob of the ring: the value is written when the hand lets go, as one edit. */
function ringKnob(name: string, value: number, values: number[], set: (value: number) => void, enabled: boolean): HTMLElement {
	return createKnob({
		label: name,
		title: `${name}: drag up or down, wheel or arrows`,
		min: values[0] ?? 0,
		max: values[values.length - 1] ?? 0,
		values,
		value,
		size: 36,
		enabled,
		wheelPause: 350,
		onChange: (next) => next !== value && set(next),
	}).root;
}
