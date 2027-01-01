// The step sequencer of the drum parts: every drum part of the song as a group of rows (one per sound), each showing
// the clip it plays in one scene, the part the editor was opened on highlighted, and an Euclid ring for the selected
// row, with the row's own length, rate, direction and swing under it (rowTools.ts). DOM and SVG: few cells, and each
// takes focus and a tooltip. Every change sends the whole new grid of that part
// to the host, which writes it into the song as one undoable edit; a step of another part makes that part the selected
// one.
import type { DrumGroup } from '../shared/drumScene.ts';
import { euclid } from '../shared/euclid.ts';
import { must } from '../shared/must.ts';
import { addRow, cycleChance, type DrumRow, type Drums, ringOf, removeRow, ringSizes, setEuclid, setSteps, STEP_COUNTS, toggleStep } from '../shared/steps.ts';
import { playedStep, rowBadge, setLength } from '../shared/stepRows.ts';
import { el, svgEl } from '../ui/dom.ts';
import { showMenuUnder } from '../ui/menu.ts';
import { rowGestures } from '../ui/stepDrag.ts';
import { rowButtons } from './rowButtons.ts';
import { rowTools, stepKnob } from './rowTools.ts';
import { type ClipHost, clipCycles, clipPosition, toolButton } from './state.ts';

const RING = 160;
const R = 64;
/** Empty lanes drawn under the parts: more than fit the tallest window, the ones that do not fit are hidden. */
const LANES = 24;
/** The sounds + offers, those the part has left out. */
const SOUNDS = ['bd', 'sd', 'cp', 'rim', 'hh', 'oh', 'lt', 'mt', 'ht', 'cr', 'rd', 'cb', 'sh', 'perc'];

/** A group as drawn: its cells by row, for the playhead and the recording's hits. */
interface Drawn {
	steps: number;
	cells: HTMLElement[][];
	leds: HTMLElement[];
	rows: DrumRow[];
}

export class StepSequencer {
	readonly root = el('div', 'seq');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private readonly ringPanel = this.root.appendChild(el('div', 'ring-panel'));
	private readonly ringSvg = this.ringPanel.appendChild(svgEl('svg', { viewBox: `0 0 ${RING} ${RING}`, width: RING, height: RING, class: 'ring' }));
	private readonly knobs = this.ringPanel.appendChild(el('div', 'knobs'));
	private readonly ringPill = this.ringPanel.appendChild(el('span', 'pill', 'Euclid'));
	private readonly rowBox = this.ringPanel.appendChild(el('div', 'row-box'));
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
		const group = must(this.groups[this.current], 'the selected part');
		if (!model.editable && group.drums) this.drums = group.drums;
		if (group.label !== before) this.ring = { group: this.current, row: 0 };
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
		this.drawLanes();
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
		if (drums && g === this.current && this.editable(g)) head.append(this.rowButtons(g, drums));
		const drawn: Drawn = { steps: drums?.steps ?? 16, cells: [], leds: [], rows: drums?.rows ?? [] };
		if (!drums?.rows.length) {
			rows.appendChild(el('div', 'empty', group.note ?? 'No sounds to show.'));
			return drawn;
		}
		// A row longer than the grid widens every row of its part, so the columns stay one under the other.
		const columns = Math.max(drums.steps, ...drums.rows.map((row) => row.hits.length));
		rows.style.setProperty('--cell', cellSize(columns));
		drums.rows.forEach((_, r) => {
			const line = this.drawRow(rows, g, drums, r, columns);
			drawn.cells.push(line.cells);
			drawn.leds.push(line.led);
		});
		return drawn;
	}

	/** + and - of the selected part: a row for another sound, and the selected row out. */
	private rowButtons(g: number, drums: Drums): HTMLElement {
		const buttons = el('div', 'part-tools');
		const offered = SOUNDS.filter((sound) => !drums.rows.some((row) => row.sound === sound));
		const add = toolButton('+', 'Add a row: another sound', false, () => {
			const pick = (sound: string) => {
				const next = addRow(drums, sound);
				this.ring = { group: g, row: next.rows.findIndex((row) => row.sound === sound) };
				this.commit(g, next);
			};
			showMenuUnder(add.getBoundingClientRect(), offered.map((sound) => ({ label: sound, run: () => pick(sound) })));
		}, !offered.length);
		const chosen = this.ring.group === g ? this.ring.row : drums.rows.length - 1;
		const sound = drums.rows[chosen]?.sound;
		const remove = toolButton('-', drums.rows.length > 1 ? `Remove the row of ${sound}` : 'A clip keeps one row', false, () => {
			this.ring = { group: g, row: Math.max(0, chosen - 1) };
			this.commit(g, removeRow(drums, chosen));
		}, drums.rows.length < 2);
		buttons.append(add, remove);
		return buttons;
	}

	/** Dim lanes on the selected part's columns from the last row down to the bottom, so the grid is as high as the ring beside it. */
	private drawLanes(): void {
		const columns = Math.max(16, this.drawn[this.current]?.cells[0]?.length ?? 0);
		const box = this.grid.appendChild(el('div', 'part lanes'));
		box.setAttribute('aria-hidden', 'true');
		box.appendChild(el('div', 'part-head'));
		const rows = box.appendChild(el('div', 'part-rows'));
		rows.style.setProperty('--cell', cellSize(columns));
		for (let i = 0; i < LANES; i++) {
			const line = rows.appendChild(el('div', 'row'));
			const lead = line.appendChild(el('div', 'row-lead'));
			lead.append(el('div', 'head'), el('div', 'row-buttons'));
			const strip = line.appendChild(el('div', 'cells'));
			for (let s = 0; s < columns; s++) strip.appendChild(el('div', `lane-cell${s % 4 === 0 && s ? ' group' : ''}`));
		}
	}

	private drawRow(parent: HTMLElement, g: number, drums: Drums, r: number, columns: number): { cells: HTMLElement[]; led: HTMLElement } {
		const editable = this.editable(g);
		const row = must(drums.rows[r], 'the drawn row');
		const line = parent.appendChild(el('div', `row${g === this.ring.group && r === this.ring.row ? ' selected' : ''}${row.muted ? ' muted' : ''}`));
		const lead = line.appendChild(el('div', 'row-lead'));
		const head = lead.appendChild(el('button', 'head'));
		const led = head.appendChild(el('span', 'led'));
		head.appendChild(el('span', 'sound', row.sound));
		const badge = rowBadge(row, drums.steps);
		lead.appendChild(rowButtons(drums, r, row, editable, (next) => this.commit(g, next)));
		head.title = `${row.sound}${badge ? ` (${badge})` : ''}: select for the Euclid ring and the row's length, rate, direction and swing`;
		head.addEventListener('click', () => {
			this.ring = { group: g, row: r };
			this.draw();
		});
		const strip = line.appendChild(el('div', 'cells'));
		const cells = Array.from({ length: columns }, (_, s) => this.drawCell(strip, row, s, drums.steps, editable, () => this.commit(g, cycleChance(drums, r, s))));
		rowGestures(strip, cells, row.hits.length, { step: (s) => this.commit(g, toggleStep(drums, r, s)), length: (n) => this.commit(g, setLength(drums, r, n)) });
		return { cells, led };
	}

	/** Step `s` of a row; past the row's end it is drawn `beyond`, and a click there makes the row that long. */
	private drawCell(strip: HTMLElement, row: Drums['rows'][number], s: number, steps: number, editable: boolean, chance: () => void): HTMLElement {
		const h = row.hits[s] ?? 0;
		const cell = strip.appendChild(el('button', 'cell'));
		if (s % 4 === 0 && s) cell.classList.add('group');
		if (s % Math.max(1, steps / 4) === 0) cell.classList.add('beat');
		if (s >= row.hits.length) cell.classList.add('beyond');
		if (h > 0) cell.classList.add('on');
		if (h > 0 && h < 1) cell.classList.add('chance');
		cell.style.setProperty('--v', String(h));
		cell.dataset.step = String(s);
		const what = s >= row.hits.length ? ': past the end of the row' : h > 0 ? (h < 1 ? `: plays ${Math.round(h * 100)}% of the time` : ': on') : '';
		cell.title = `${row.sound} step ${s + 1}${what}${editable ? '. Click: on/off, right-click: chance, drag: the row ends there' : ''}`;
		cell.disabled = !editable;
		cell.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			if (editable && s < row.hits.length) chance();
		});
		return cell;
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
		this.rowBox.replaceChildren();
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
		// A row that is no Euclid rhythm shows its own hits on the whole row; the knobs then start from its hit count.
		const length = row.hits.length;
		const plain = !ring.euclid && ring.n === length && ring.r === 0;
		this.drawRingShape(plain ? row.hits.map((h) => h > 0) : euclid(ring.k, ring.n, ring.r));
		const editable = this.editable(g);
		const sizes = ringSizes(length);
		const write = (k: number, n: number, rot: number) => this.commit(g, setEuclid(drums, r, k, n, rot));
		this.knobs.append(
			stepKnob('hits', ring.k, range(0, ring.n), (v) => write(v, ring.n, ring.r), editable),
			// Only step counts that divide the row: `bd(5,12)` cannot be drawn on 16 steps.
			stepKnob('steps', ring.n, sizes.length ? sizes : [length], (n) => write(Math.min(ring.k, n), n, ring.r % n), editable),
			stepKnob('rotate', ring.r, range(0, Math.max(0, ring.n - 1)), (v) => write(ring.k, ring.n, v), editable),
		);
		this.rowBox.appendChild(rowTools(drums, r, editable, (next) => this.commit(g, next)));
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
		// Steps of 64ths since the clip's first cycle, so groups of 16 and 32 steps move together, and a row with its
		// own length finds its place in its loop.
		const cycles = clipCycles(this.host.state);
		const now = cycles === undefined ? -1 : Math.floor(cycles * 64 + 1e-9);
		if (now === this.lastStep) return;
		for (const drawn of this.drawn) {
			drawn.cells.forEach((cells, r) => {
				const row = drawn.rows[r];
				const step = now < 0 || !row ? -1 : (playedStep(row, drawn.steps, now / 64) ?? -1);
				cells.forEach((cell, s) => cell.classList.toggle('now', s === step));
				drawn.leds[r]?.classList.toggle('lit', step >= 0 && !row?.muted && (row?.hits[step] ?? 0) > 0);
			});
		}
		this.lastStep = now;
	}
}

const cellSize = (columns: number) => (columns > 16 ? '18px' : '22px');
const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

