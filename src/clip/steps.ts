// The step sequencer of the drum parts: every drum part of the song as a group of rows (one per sound), each showing
// the clip it plays in one scene, the part the editor was opened on highlighted, and an Euclid ring for the selected
// row. DOM and SVG: few cells, and each takes focus and a tooltip. Every change sends the whole new grid of that part
// to the host, which writes it into the song as one undoable edit; a step of another part makes that part the selected
// one.
import type { DrumGroup } from '../shared/drumScene.ts';
import { euclid } from '../shared/euclid.ts';
import { cycleChance, type Drums, ringOf, ringSizes, setEuclid, setSteps, STEP_COUNTS, toggleStep } from '../shared/steps.ts';
import { el, svgEl } from '../ui/dom.ts';
import { createKnob } from '../ui/knob.ts';
import { type ClipHost, clipPosition, toolButton } from './state.ts';

const RING = 160;
const R = 64;

/** A group as drawn: its cells by row, for the playhead and the recording's hits. */
interface Drawn {
	steps: number;
	cells: HTMLElement[][];
	leds: HTMLElement[];
	hits: number[][];
}

export class StepSequencer {
	readonly root = el('div', 'seq');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private readonly ringPanel = this.root.appendChild(el('div', 'ring-panel'));
	private readonly ringSvg = this.ringPanel.appendChild(svgEl('svg', { viewBox: `0 0 ${RING} ${RING}`, width: RING, height: RING, class: 'ring' }));
	private readonly knobs = this.ringPanel.appendChild(el('div', 'knobs'));
	private readonly ringPill = this.ringPanel.appendChild(el('span', 'pill', 'Euclid'));
	private needle: SVGLineElement | undefined;
	/** The selected part's drums, as the last gesture left them. */
	private drums: Drums | undefined;
	private groups: DrumGroup[] = [];
	/** The group of the selected part, and the row of the Euclid ring (in any group). */
	private current = 0;
	private ring = { group: 0, row: 0 };
	private drawn: Drawn[] = [];
	private lastStep = -1;

	constructor(private readonly host: ClipHost) {}

	get steps(): number {
		return this.drums?.steps ?? 16;
	}

	/** For the test report: the selected part's rows, steps and hits, and the groups shown. */
	counts(): { rows: number; steps: number; hits: number; groups: number } {
		const drums = this.drums;
		return { rows: drums?.rows.length ?? 0, steps: drums?.steps ?? 0, hits: drums?.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0) ?? 0, groups: this.groups.length };
	}

	setModel(): void {
		const model = this.host.state.model;
		const drums = model?.drums;
		if (!model || !drums) return;
		const before = this.groups[this.current]?.label;
		this.drums = drums;
		this.groups = model.groups?.length ? model.groups : [{ chain: -1, label: model.label, name: model.name, color: model.color, bank: model.bank, drums, editable: model.editable, selected: true }];
		this.current = Math.max(0, this.groups.findIndex((g) => g.selected));
		// A read-only clip (one that changes from cycle to cycle) shows the scene's cycle, as the other groups do.
		const own = this.groups[this.current].drums;
		if (!model.editable && own) this.drums = own;
		if (this.groups[this.current].label !== before) this.ring = { group: this.current, row: 0 };
		this.ring.group = Math.min(this.ring.group, this.groups.length - 1);
		this.ring.row = Math.min(this.ring.row, Math.max(0, (this.drumsOf(this.ring.group)?.rows.length ?? 1) - 1));
	}

	private drumsOf(group: number): Drums | undefined {
		return group === this.current ? this.drums : this.groups[group]?.drums;
	}

	private editable(group: number): boolean {
		return group === this.current ? !!this.host.state.model?.editable : !!this.groups[group]?.editable;
	}

	/** The toolbar's part for drums: the steps a bar of the selected part. */
	tools(): HTMLElement[] {
		const drums = this.drums;
		const model = this.host.state.model;
		if (!drums || !model) return [];
		const scene = model.scene === undefined || this.groups.length < 2 ? [] : [el('span', 'label scene', `Bar ${model.scene + 1}`)];
		scene.forEach((label) => (label.title = 'The scene shown: what every drum part plays in this bar of the song'));
		return [...scene, el('span', 'label', 'Steps'), ...STEP_COUNTS.map((count) => toolButton(String(count), `${count} steps a bar`, count === drums.steps, () => this.commit(this.current, setSteps(drums, count)), !model.editable))];
	}

	draw(): void {
		if (!this.host.state.model || !this.drums) return;
		this.grid.replaceChildren();
		this.drawn = this.groups.map((group, g) => this.drawGroup(group, g));
		this.markHits();
		this.drawRing();
		this.lastStep = -1;
	}

	/** A part: its name and color at the left, its rows at the right; the selected part's group is highlighted. */
	private drawGroup(group: DrumGroup, g: number): Drawn {
		const box = this.grid.appendChild(el('div', `part${g === this.current ? ' selected' : ''}`));
		box.dataset.label = group.label;
		if (group.color) box.style.setProperty('--track-color', group.color);
		const head = box.appendChild(el('div', 'part-head'));
		head.append(el('span', 'part-name', group.label || group.name));
		if (group.clip) head.append(el('span', 'part-clip', group.clip));
		head.title = `${group.label || group.name}${group.clip ? `, clip ${group.clip}` : ''}${group.bank ? ` (${group.bank})` : ''}${group.note ? `: ${group.note}` : ''}`;
		const rows = box.appendChild(el('div', 'part-rows'));
		const drums = this.drumsOf(g);
		const drawn: Drawn = { steps: drums?.steps ?? 16, cells: [], leds: [], hits: [] };
		if (!drums?.rows.length) {
			rows.appendChild(el('div', 'empty', group.note ?? 'No sounds to show.'));
			return drawn;
		}
		rows.style.setProperty('--cell', drums.steps > 16 ? '18px' : '22px');
		drums.rows.forEach((row, r) => {
			const line = this.drawRow(rows, g, drums, row, r);
			drawn.cells.push(line.cells);
			drawn.leds.push(line.led);
			drawn.hits.push(row.hits);
		});
		return drawn;
	}

	private drawRow(parent: HTMLElement, g: number, drums: Drums, row: Drums['rows'][number], r: number): { cells: HTMLElement[]; led: HTMLElement } {
		const editable = this.editable(g);
		const line = parent.appendChild(el('div', `row${g === this.ring.group && r === this.ring.row ? ' selected' : ''}`));
		const head = line.appendChild(el('button', 'head'));
		const led = head.appendChild(el('span', 'led'));
		head.appendChild(el('span', 'sound', row.sound));
		head.title = `${row.sound}: select for the Euclid ring`;
		head.addEventListener('click', () => {
			this.ring = { group: g, row: r };
			this.draw();
		});
		const strip = line.appendChild(el('div', 'cells'));
		const cells = row.hits.map((h, s) => {
			const cell = strip.appendChild(el('button', 'cell'));
			if (s % 4 === 0 && s) cell.classList.add('group');
			if (s % Math.max(1, drums.steps / 4) === 0) cell.classList.add('beat');
			if (h > 0) cell.classList.add('on');
			if (h > 0 && h < 1) cell.classList.add('chance');
			cell.style.setProperty('--v', String(h));
			cell.dataset.step = String(s);
			cell.title = `${row.sound} step ${s + 1}${h > 0 ? (h < 1 ? `: plays ${Math.round(h * 100)}% of the time` : ': on') : ''}${editable ? '. Click: on/off, right-click: chance' : ''}`;
			cell.disabled = !editable;
			cell.addEventListener('click', () => this.commit(g, toggleStep(drums, r, s)));
			cell.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				if (editable) this.commit(g, cycleChance(drums, r, s));
			});
			return cell;
		});
		return { cells, led };
	}

	/** Steps the recording heard, outlined in the selected part's grid. */
	markHits(): void {
		for (const drawn of this.drawn) for (const row of drawn.cells) for (const cell of row) cell.classList.remove('rec');
		const cells = this.drawn[this.current]?.cells ?? [];
		for (const hit of this.host.state.record.hits) cells[hit.row]?.[hit.step]?.classList.add('rec');
	}

	/** A gesture on group `g`: the selected part's grid, or another part, which becomes the selected one. */
	private commit(g: number, next: Drums): void {
		this.host.state.refused = undefined;
		const group = this.groups[g];
		if (g !== this.current && group) {
			this.groups = this.groups.map((other, i) => ({ ...other, selected: i === g, ...(i === g ? { drums: next } : {}) }));
			this.current = g;
			this.ring = { group: g, row: this.ring.group === g ? this.ring.row : 0 };
			this.drums = next;
			this.host.refreshBar();
			this.draw();
			this.host.post({ type: 'drums', drums: next, part: { label: group.label, ...(group.clip ? { clip: group.clip } : {}) } });
			return;
		}
		this.drums = next;
		this.host.refreshBar();
		this.draw();
		this.host.post({ type: 'drums', drums: next });
	}

	/** The ring's row as dots on a circle, its hits joined by a polygon, and knobs for hits, steps and rotate. */
	private drawRing(): void {
		this.ringSvg.replaceChildren();
		this.knobs.replaceChildren();
		const { group: g, row: r } = this.ring;
		const drums = this.drumsOf(g);
		const row = drums?.rows[r];
		const color = this.groups[g]?.color;
		if (color) this.ringPanel.style.setProperty('--track-color', color);
		else this.ringPanel.style.removeProperty('--track-color');
		if (!drums || !row) return;
		const ring = ringOf(drums, r);
		this.ringPill.classList.toggle('on', ring.euclid);
		this.ringPill.title = ring.euclid ? `Written as ${row.sound}(${ring.k},${ring.n}${ring.r ? `,${ring.r}` : ''})` : 'Plain steps: turn a knob to make it an Euclid rhythm';
		// A row that is no Euclid rhythm shows its own hits on the whole grid; the knobs then start from its hit count.
		const plain = !ring.euclid && ring.n === drums.steps && ring.r === 0;
		this.drawRingShape(plain ? row.hits.map((h) => h > 0) : euclid(ring.k, ring.n, ring.r));
		const editable = this.editable(g);
		const sizes = ringSizes(drums.steps);
		const write = (k: number, n: number, rot: number) => this.commit(g, setEuclid(drums, r, k, n, rot));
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

	/** The current step lights its column in every group, and the ring's needle points at it. */
	tick(): void {
		if (!this.drums) return;
		const position = clipPosition(this.host.state);
		if (this.needle) {
			this.needle.style.display = position === undefined ? 'none' : '';
			if (position !== undefined) this.needle.setAttribute('transform', `rotate(${position * 360} ${RING / 2} ${RING / 2})`);
		}
		// Steps of 64ths, so groups of 16 and 32 steps move together.
		const now = position === undefined ? -1 : Math.floor(position * 64 + 1e-9);
		if (now === this.lastStep) return;
		for (const drawn of this.drawn) {
			const step = now < 0 ? -1 : Math.floor((now * drawn.steps) / 64);
			drawn.cells.forEach((cells, r) => {
				cells.forEach((cell, s) => cell.classList.toggle('now', s === step));
				drawn.leds[r]?.classList.toggle('lit', step >= 0 && (drawn.hits[r]?.[step] ?? 0) > 0);
			});
		}
		this.lastStep = now;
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
