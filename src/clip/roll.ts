// The piano roll of a melody part: keys on the left, the bars of the clip, notes in the track color shaded by velocity,
// a velocity lane under them. One canvas, so a redraw for the playhead is one pass. Every gesture sends the whole new
// clip to the host, which writes it into the song as one undoable edit.
import { mixColors } from '../shared/colors.ts';
import { degreeToken, degreeToMidi, drawnVelocity, noteName, type RollNote } from '../shared/pianoroll.ts';
import { fitBar, type Picked } from '../shared/noteEdit.ts';
import { scaleFlats } from '../shared/scaleLock.ts';
import { cssContext, fitCanvas, roundRect } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';
import { barTools, snapTools, soundTool } from './melodyTools.ts';
import { handTools, KeysDrag, ROW_TOUCH } from './rollHand.ts';
import { isTouch } from '../ui/touch.ts';
import { type KeyedRoll, RollKeys } from './rollKeys.ts';
import { drawPlayhead, drawRuler, RULER } from './rollLanes.ts';
import { scaleButton } from './scaleButton.ts';
import { type ClipHost, clipPosition, toolButton } from './state.ts';

const KEYS = 56;
/** The velocity lane: 64 px, less in a short panel so the notes keep most of the height. */
const VEL_MAX = 64;
const VEL_MIN = 28;
const BLACK = new Set([1, 3, 6, 8, 10]);
/** The rows there are to scroll through: c0 to c8, or three octaves of a scale up and down. */
const PITCH_ROWS = [12, 108] as const;
const DEGREE_ROWS = [-21, 28] as const;
const CHANCES = [1, 0.75, 0.5, 0.25];

type Drag =
	| { kind: 'move'; x0: number; y0: number; originals: Map<number, RollNote>; changed: boolean }
	| { kind: 'resize'; index: number; changed: boolean }
	| { kind: 'velocity'; indices: number[]; changed: boolean };

interface PlayedRow {
	start: number;
	length: number;
	row: number;
	velocity: number;
}

export class PianoRoll implements KeyedRoll {
	readonly root = el('div', 'roll');
	private readonly canvas = this.root.appendChild(el('canvas'));
	/** The notes as the hand moves them; the host's model replaces them after each write. */
	private notes: RollNote[] = [];
	private selected = new Set<number>();
	/** Steps per cycle the notes snap to. */
	snap = 16;
	private snapChosen = false;
	private fold = false;
	private rowH = isTouch() ? ROW_TOUCH : 12;
	/** The first row shown (rows scroll when they do not fit). */
	private scrollRow = 0;
	private scrolled = false;
	/** The velocities were changed by hand here: writes carry `.velocity(...)` from now on. */
	private velocityTouched = false;
	private drag: Drag | undefined;
	readonly keys: RollKeys;
	private readonly keysDrag = new KeysDrag(this, (row, on) => this.hear(row, on));
	/** A canvas does not read CSS variables: the theme's font, as the page has it. */
	private readonly font = getComputedStyle(document.body).fontFamily || 'sans-serif';

	constructor(private readonly host: ClipHost) {
		this.root.tabIndex = 0;
		this.keys = new RollKeys(this, host);
		this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
		this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event));
		this.canvas.addEventListener('pointermove', (event) => this.pointerMove(event));
		for (const end of ['pointerup', 'pointercancel'])
			this.canvas.addEventListener(end, () => {
				const done = this.drag;
				this.drag = undefined;
				this.keysDrag.end();
				if (done?.changed) this.commit();
				if (isTouch()) this.host.refreshBar();
			});
		this.canvas.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
		this.root.addEventListener('keydown', (event) => host.state.model?.melody && host.state.model.editable && this.keys.press(event));
	}

	get noteCount(): number {
		return this.notes.length;
	}

	get ghostCount(): number {
		return this.ghosts().length;
	}

	/** A new model from the host. `reset` scrolls to the notes again (another part, another length). */
	setModel(reset: boolean): void {
		const melody = this.host.state.model?.melody;
		if (melody) {
			const before = new Set([...this.selected].map((i) => this.notes[i] && `${this.notes[i].start}:${this.notes[i].pitch}`));
			this.notes = melody.notes.map((n) => ({ ...n }));
			this.selected = new Set(this.notes.map((n, i) => (before.has(`${n.start}:${n.pitch}`) ? i : -1)).filter((i) => i >= 0));
			// The line's own subdivision, or a sixteenth for an empty clip.
			if (!this.snapChosen) this.snap = this.notes.length ? melody.grid : 16;
		}
		if (reset) this.scrolled = false;
	}

	/** The toolbar's part for the roll. */
	tools(): HTMLElement[] {
		return [
			soundTool(this.host),
			...barTools(this.host),
			...snapTools(this.snap, (snap) => this.setSnap(snap)),
			scaleButton(this.host),
			toolButton('Fold', 'Only the rows that have notes (F)', this.fold, () => this.toggleFold()),
			...handTools(this),
		];
	}

	private redraw(): void {
		this.host.refreshBar();
		this.draw();
	}

	setSnap(snap: number): void {
		this.snap = snap;
		this.snapChosen = true;
		this.redraw();
	}

	toggleFold(): void {
		this.fold = !this.fold;
		this.scrolled = false;
		this.redraw();
	}

	scrollRows(rows: number): void {
		this.scrollRow += rows;
		this.draw();
	}

	get picked(): Picked {
		return { notes: this.notes, selected: this.selected };
	}

	set picked({ notes, selected }: Picked) {
		[this.notes, this.selected] = [notes, selected];
	}

	get inScale(): boolean {
		return this.degrees();
	}

	get velocityWritable(): boolean {
		return !!this.host.state.model?.melody?.velocityWritable;
	}

	velocityChanged(): void {
		this.velocityTouched = true;
	}

	// ---- geometry -------------------------------------------------------------------------------------------------------

	get cycles(): number {
		return this.host.state.model?.cycles ?? 1;
	}
	private gridW(): number {
		return Math.max(1, this.root.clientWidth - KEYS);
	}
	private gridH(): number {
		return Math.max(1, this.root.clientHeight - RULER - this.velH());
	}
	private velH(): number {
		return Math.round(Math.max(VEL_MIN, Math.min(VEL_MAX, this.root.clientHeight * 0.22)));
	}
	private visibleRows(): number {
		return Math.max(1, Math.floor(this.gridH() / this.rowH));
	}
	private xOf(t: number): number {
		return KEYS + (t / this.cycles) * this.gridW();
	}
	private tOf(x: number): number {
		return ((x - KEYS) / this.gridW()) * this.cycles;
	}
	private snapT(t: number): number {
		return Math.round(t * this.snap) / this.snap;
	}
	private floorT(t: number): number {
		return Math.floor(t * this.snap + 1e-9) / this.snap;
	}
	/** The row a note sits in: its pitch for names and numbers, its degree under a scale. */
	private degrees(): boolean {
		return this.host.state.model?.melody?.style === 'degrees';
	}
	private track(): string {
		return this.host.state.model?.color ?? this.host.colors().solo;
	}

	/** The engine's notes in row values: MIDI, or the degree that gives that MIDI under the scale. */
	private playedRows(): PlayedRow[] {
		const model = this.host.state.model;
		const out: PlayedRow[] = [];
		for (const p of model?.played ?? []) {
			if (p.pitch === undefined || p.start < -1e-9 || p.start >= this.cycles) continue;
			let row: number | undefined = Math.round(p.pitch);
			if (this.degrees()) {
				const scale = model?.scaleSteps;
				row = undefined;
				if (scale) for (let d = -28; d <= 42; d++) if (degreeToMidi(d, scale) === Math.round(p.pitch)) row = d;
			}
			if (row !== undefined) out.push({ start: p.start, length: p.length, row, velocity: p.velocity ?? 1 });
		}
		return out;
	}

	/** The engine's notes that the string does not hold: drawn grey. */
	private ghosts(): PlayedRow[] {
		return this.playedRows().filter((p) => !this.notes.some((n) => Math.abs(n.start - p.start) < 1e-6 && Math.round(n.pitch) === p.row));
	}

	/** The rows shown, highest first. */
	private rows(): number[] {
		const values = [...this.notes.map((n) => Math.round(n.pitch)), ...this.playedRows().map((p) => p.row), ...this.host.state.record.notes.map((n) => Math.round(n.pitch))];
		if (this.fold && values.length) return [...new Set(values)].sort((a, b) => b - a);
		// The same rows whatever the notes are: a new note must not move the others under the hand.
		const [low, high] = this.degrees() ? DEGREE_ROWS : PITCH_ROWS;
		const lo = Math.min(low, ...values);
		const hi = Math.max(high, ...values);
		const out: number[] = [];
		for (let v = hi; v >= lo; v--) out.push(v);
		return out;
	}

	private rowLabel(value: number): string {
		const model = this.host.state.model;
		if (!model?.melody) return String(value);
		if (this.degrees() && model.scaleSteps) {
			return `${value} ${noteName(degreeToMidi(value, model.scaleSteps), scaleFlats(model.scaleSteps, model.scale))}`;
		}
		if (this.degrees()) return String(value);
		return noteName(value, model.melody.flats);
	}

	private rowAtY(y: number, list: number[]): number | undefined {
		const index = Math.floor((y - RULER) / this.rowH) + this.scrollRow;
		return list[Math.max(0, Math.min(list.length - 1, index))];
	}

	private yOfRow(value: number, list: number[]): number | undefined {
		const index = list.indexOf(value);
		return index < 0 ? undefined : RULER + (index - this.scrollRow) * this.rowH;
	}

	private noteAt(x: number, y: number, list: number[]): number | undefined {
		for (let i = this.notes.length - 1; i >= 0; i--) {
			const n = this.notes[i];
			if (!n) continue;
			const top = this.yOfRow(Math.round(n.pitch), list);
			if (top === undefined) continue;
			if (y >= top && y < top + this.rowH && x >= this.xOf(n.start) && x <= this.xOf(n.start + n.length)) return i;
		}
		return undefined;
	}

	// ---- drawing --------------------------------------------------------------------------------------------------------

	draw(): void {
		if (!this.host.state.model?.melody || !this.root.isConnected) return;
		const w = this.root.clientWidth;
		const h = this.root.clientHeight;
		fitCanvas(this.canvas, w, h, true);
		const g = cssContext(this.canvas);
		g.clearRect(0, 0, w, h);
		const list = this.rows();
		this.keepScroll(list);
		this.drawRows(g, list, w);
		this.drawGrid(g);
		this.drawGhosts(g, list);
		g.save();
		g.beginPath();
		g.rect(KEYS, RULER, w - KEYS, this.gridH());
		g.clip();
		this.drawNotes(g, list);
		this.drawRecorded(g, list);
		g.restore();
		this.drawKeys(g, list);
		g.fillStyle = this.host.colors().bg;
		g.fillRect(0, RULER + this.gridH(), w, h - RULER - this.gridH());
		drawRuler(g, { xOf: (t) => this.xOf(t), cycles: this.cycles, from: this.host.state.model?.from ?? 0, width: w, colors: this.host.colors(), font: this.font });
		this.drawVelocity(g, w);
		const position = clipPosition(this.host.state);
		if (position !== undefined) drawPlayhead(g, this.xOf(position), h, this.host.colors().play);
	}

	private keepScroll(list: number[]): void {
		const shown = this.visibleRows();
		if (!this.scrolled) {
			// Centre the notes the first time, and when the rows change by a fold.
			const values = this.notes.map((n) => list.indexOf(Math.round(n.pitch))).filter((i) => i >= 0);
			const middle = values.length ? (Math.min(...values) + Math.max(...values)) / 2 : list.indexOf(this.degrees() ? 4 : 54);
			this.scrollRow = Math.max(0, Math.min(list.length - shown, Math.round(middle - shown / 2)));
			this.scrolled = true;
		}
		this.scrollRow = Math.max(0, Math.min(Math.max(0, list.length - shown), this.scrollRow));
	}

	/** Row shading: black keys darker, the root of each octave (or scale) with a line. */
	private drawRows(g: CanvasRenderingContext2D, list: number[], w: number): void {
		const colors = this.host.colors();
		const scale = this.host.state.model?.scaleSteps;
		const gridBottom = RULER + this.gridH();
		g.fillStyle = colors.bg;
		g.fillRect(KEYS, RULER, w - KEYS, this.gridH());
		list.forEach((value, index) => {
			const y = RULER + (index - this.scrollRow) * this.rowH;
			if (y + this.rowH < RULER || y > gridBottom) return;
			const pc = this.degrees() ? 0 : ((value % 12) + 12) % 12;
			if (!this.degrees() && BLACK.has(pc)) {
				g.fillStyle = colors.shade;
				g.fillRect(KEYS, y, w - KEYS, this.rowH);
			}
			const root = this.degrees() ? !!scale && ((value % scale.steps.length) + scale.steps.length) % scale.steps.length === 0 : pc === 0;
			if (root) {
				g.fillStyle = colors.bar;
				g.fillRect(KEYS, y + this.rowH - 1, w - KEYS, 1);
			}
		});
	}

	/** Bars, beats and the snap grid. */
	private drawGrid(g: CanvasRenderingContext2D): void {
		const colors = this.host.colors();
		const cycles = this.cycles;
		for (let step = 0; step <= cycles * this.snap; step++) {
			const t = step / this.snap;
			const isBar = Math.abs(t - Math.round(t)) < 1e-9;
			const isBeat = Math.abs(t * 4 - Math.round(t * 4)) < 1e-9;
			if (!isBar && !isBeat && this.gridW() / (cycles * this.snap) < 6) continue;
			g.fillStyle = isBar ? colors.bar : isBeat ? colors.beat : colors.sub;
			g.fillRect(Math.round(this.xOf(t)), RULER, 1, this.gridH());
		}
	}

	/** What the engine plays that the string does not hold. */
	private drawGhosts(g: CanvasRenderingContext2D, list: number[]): void {
		g.strokeStyle = this.host.colors().ghost;
		g.lineWidth = 1;
		for (const p of this.ghosts()) {
			const y = this.yOfRow(p.row, list);
			if (y === undefined || y < RULER - this.rowH || y > RULER + this.gridH()) continue;
			g.strokeRect(Math.round(this.xOf(p.start)) + 0.5, y + 1.5, Math.max(2, this.xOf(p.start + p.length) - this.xOf(p.start) - 1), this.rowH - 3);
		}
	}

	private drawNotes(g: CanvasRenderingContext2D, list: number[]): void {
		const colors = this.host.colors();
		const track = this.track();
		this.notes.forEach((n, i) => {
			const y = this.yOfRow(Math.round(n.pitch), list);
			if (y === undefined) return;
			const x = this.xOf(n.start);
			const nw = Math.max(3, this.xOf(n.start + n.length) - x - 1);
			// A note outside the scale (`2#`) is grey, as Live draws it.
			g.fillStyle = mixColors(n.accidental ? colors.dim : track, colors.bg, 0.35 + 0.65 * Math.max(0, Math.min(1, n.velocity)));
			roundRect(g, x + 0.5, y + 1, nw, this.rowH - 2, 2);
			g.fill();
			g.strokeStyle = this.selected.has(i) ? colors.solo : mixColors(colors.edge, track, 0.35);
			g.lineWidth = this.selected.has(i) ? 1.5 : 1;
			g.stroke();
			if (n.chance < 1) {
				// A small triangle: the note plays only sometimes.
				g.fillStyle = colors.fg;
				g.beginPath();
				g.moveTo(x + 1, y + 1);
				g.lineTo(x + 5, y + 1);
				g.lineTo(x + 1, y + 5);
				g.fill();
			}
			if (nw >= 28 && this.rowH >= 10) {
				g.fillStyle = colors.onAccent;
				g.font = `9px ${this.font}`;
				g.fillText(n.accidental ? degreeToken(n.pitch, n.accidental) : this.rowLabel(Math.round(n.pitch)), x + 4, y + this.rowH - 3);
			}
		});
	}

	/** What the recording heard so far, in the MIDI color, over the clip. */
	private drawRecorded(g: CanvasRenderingContext2D, list: number[]): void {
		const colors = this.host.colors();
		for (const n of this.host.state.record.notes) {
			const y = this.yOfRow(Math.round(n.pitch), list);
			if (y === undefined) continue;
			const x = this.xOf(n.start);
			g.fillStyle = mixColors(colors.midi, colors.bg, 0.4 + 0.6 * n.velocity);
			roundRect(g, x + 0.5, y + 1, Math.max(3, this.xOf(n.start + n.length) - x - 1), this.rowH - 2, 2);
			g.fill();
			g.strokeStyle = colors.rec;
			g.lineWidth = 1.5;
			g.stroke();
		}
	}

	/** A key at the left is pressed: its note is heard, and the key lit. A degree of a scale we cannot name has no pitch. */
	private hear(row: number, on: boolean): void {
		const { melody, scaleSteps } = this.host.state.model ?? {};
		const pitch = melody?.style !== 'degrees' ? row : scaleSteps && degreeToMidi(row, scaleSteps);
		if (pitch !== undefined && pitch >= 0 && pitch <= 127) this.host.post({ type: 'note', pitch, on, heard: true });
		this.draw();
	}

	private drawKeys(g: CanvasRenderingContext2D, list: number[]): void {
		const colors = this.host.colors();
		const gridBottom = RULER + this.gridH();
		list.forEach((value, index) => {
			const y = RULER + (index - this.scrollRow) * this.rowH;
			if (y + this.rowH < RULER || y > gridBottom) return;
			const pc = ((value % 12) + 12) % 12;
			const black = !this.degrees() && BLACK.has(pc);
			g.fillStyle = colors.keyWhite;
			g.fillRect(0, y, KEYS - 1, this.rowH);
			if (black) {
				g.fillStyle = colors.keyBlack;
				g.fillRect(0, y, 34, this.rowH);
			}
			if (this.keysDrag.pressed === value) {
				g.fillStyle = this.track();
				g.fillRect(0, y, KEYS - 1, this.rowH);
			}
			g.fillStyle = colors.border;
			g.fillRect(0, y + this.rowH - 1, KEYS - 1, 1);
			if (this.notes.some((n) => Math.round(n.pitch) === value)) {
				g.fillStyle = this.track();
				g.fillRect(KEYS - 4, y, 3, this.rowH);
			}
			if ((this.degrees() || pc === 0 || this.fold) && this.rowH >= 9) {
				g.fillStyle = black ? colors.keyWhite : colors.keyBlack;
				g.font = `9.5px ${this.font}`;
				g.fillText(this.rowLabel(value), black ? 37 : 3, y + this.rowH - 3);
			}
		});
	}

	/** A stem per note, its height the velocity. */
	private drawVelocity(g: CanvasRenderingContext2D, w: number): void {
		const colors = this.host.colors();
		const gridBottom = RULER + this.gridH();
		const top = gridBottom + 1;
		const laneH = this.velH() - 10;
		g.fillStyle = colors.border;
		g.fillRect(0, gridBottom, w, 1);
		g.fillStyle = colors.dim;
		g.font = `10px ${this.font}`;
		g.fillText('Velocity', 6, top + 14);
		this.notes.forEach((n, i) => {
			const x = Math.round(this.xOf(n.start)) + 0.5;
			const v = Math.max(0, Math.min(1, n.velocity));
			const y = top + 4 + laneH * (1 - v);
			const color = mixColors(this.track(), colors.bg, 0.35 + 0.65 * v);
			g.strokeStyle = color;
			g.lineWidth = 1;
			g.beginPath();
			g.moveTo(x, top + 4 + laneH);
			g.lineTo(x, y);
			g.stroke();
			g.fillStyle = this.selected.has(i) ? colors.solo : color;
			g.beginPath();
			g.arc(x, y, 2.5, 0, Math.PI * 2);
			g.fill();
		});
	}

	// ---- gestures -------------------------------------------------------------------------------------------------------

	private local(event: PointerEvent | MouseEvent): { x: number; y: number } {
		const rect = this.canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	private pointerDown(event: PointerEvent): void {
		this.root.focus();
		const model = this.host.state.model;
		if (!model?.melody) return;
		const { x, y } = this.local(event);
		if (x < KEYS && y >= RULER && y <= RULER + this.gridH()) {
			this.canvas.setPointerCapture(event.pointerId);
			return this.keysDrag.start(y, this.rowAtY(y, this.rows()));
		}
		if (!model.editable) return;
		if (y > RULER + this.gridH()) return this.grabVelocity(event, x, y);
		if (y < RULER) return;
		if (x < KEYS) return;
		const list = this.rows();
		const hit = this.noteAt(x, y, list);
		if (event.button === 2) return this.cycleChance(hit);
		if (hit !== undefined) this.grabNote(hit, x, y, event.shiftKey);
		else if (!this.addNote(x, y, list)) return;
		this.canvas.setPointerCapture(event.pointerId);
		this.draw();
	}

	/** The velocity lane: the stem nearest the pointer, with every note that starts with it (a chord has one velocity). */
	private grabVelocity(event: PointerEvent, x: number, y: number): void {
		let best: number | undefined;
		let distance = 6;
		this.notes.forEach((n, i) => {
			const d = Math.abs(this.xOf(n.start) - x);
			if (d < distance || (d === distance && this.selected.has(i))) {
				best = i;
				distance = d;
			}
		});
		const start = best === undefined ? undefined : this.notes[best]?.start;
		if (start === undefined || !this.host.state.model?.melody?.velocityWritable) return;
		const indices = this.notes.map((n, i) => (Math.abs(n.start - start) < 1e-9 ? i : -1)).filter((i) => i >= 0);
		this.drag = { kind: 'velocity', indices, changed: false };
		this.setVelocity(y);
		this.canvas.setPointerCapture(event.pointerId);
	}

	/** A right click: the note plays less often, 100% then 75, 50, 25 and round again. */
	private cycleChance(hit: number | undefined): void {
		const note = hit === undefined ? undefined : this.notes[hit];
		if (hit === undefined || !note) return;
		const index = CHANCES.findIndex((c) => Math.abs(c - note.chance) < 1e-6);
		this.notes[hit] = { ...note, chance: CHANCES[(index + 1) % CHANCES.length] ?? 1 };
		this.draw();
		this.commit();
	}

	private grabNote(hit: number, x: number, y: number, shift: boolean): void {
		if (shift) {
			if (this.selected.has(hit)) this.selected.delete(hit);
			else this.selected.add(hit);
		} else if (!this.selected.has(hit)) this.selected = new Set([hit]);
		const n = this.notes[hit];
		if (n && x > this.xOf(n.start + n.length) - 6) this.drag = { kind: 'resize', index: hit, changed: false };
		else this.drag = { kind: 'move', x0: x, y0: y, originals: new Map([...this.selected].flatMap((i) => (this.notes[i] ? [[i, { ...this.notes[i] }] as const] : []))), changed: false };
	}

	/** A click on an empty place adds a note one snap step long, ready to be dragged longer. */
	private addNote(x: number, y: number, list: number[]): boolean {
		const pitch = this.rowAtY(y, list);
		if (pitch === undefined) return false;
		const start = Math.max(0, Math.min(this.cycles - 1 / this.snap, this.floorT(this.tOf(x))));
		this.notes.push(fitBar({ start, length: 1 / this.snap, pitch, velocity: drawnVelocity(this.notes, start), chance: 1 }));
		this.selected = new Set([this.notes.length - 1]);
		this.drag = { kind: 'resize', index: this.notes.length - 1, changed: true };
		return true;
	}

	private pointerMove(event: PointerEvent): void {
		const { x, y } = this.local(event);
		const drag = this.drag;
		if (this.keysDrag.move(y, this.rowH, () => this.rowAtY(y, this.rows()))) return;
		if (!drag) return this.hover(x, y);
		if (drag.kind === 'velocity') return this.setVelocity(y);
		if (drag.kind === 'resize') {
			const n = this.notes[drag.index];
			if (!n) return;
			const end = Math.max(n.start + 1 / this.snap, this.snapT(this.tOf(x)));
			const next = fitBar({ ...n, length: end - n.start });
			if (Math.abs(next.length - n.length) > 1e-9) {
				this.notes[drag.index] = next;
				drag.changed = true;
			}
			return this.draw();
		}
		const list = this.rows();
		const dt = this.snapT(this.tOf(x) - this.tOf(drag.x0));
		const from = this.rowAtY(drag.y0, list);
		const to = this.rowAtY(y, list);
		const dp = from === undefined || to === undefined ? 0 : to - from;
		for (const [i, original] of drag.originals) {
			const start = Math.max(0, Math.min(this.cycles - original.length, original.start + dt));
			const next = fitBar({ ...original, start, pitch: original.pitch + dp });
			if (next.start !== this.notes[i]?.start || next.pitch !== this.notes[i]?.pitch) drag.changed = true;
			this.notes[i] = next;
		}
		this.draw();
	}

	/** The cursor says what a press would do there. */
	private hover(x: number, y: number): void {
		const model = this.host.state.model;
		if (!model?.editable || !model.melody) return;
		const hit = this.noteAt(x, y, this.rows());
		const note = hit === undefined ? undefined : this.notes[hit];
		this.canvas.style.cursor = note && x > this.xOf(note.start + note.length) - 6 ? 'ew-resize' : note ? 'move' : y > RULER + this.gridH() ? 'ns-resize' : 'crosshair';
	}

	private wheel(event: WheelEvent): void {
		if (!this.host.state.model?.melody) return;
		event.preventDefault();
		if (event.altKey) this.rowH = Math.max(8, Math.min(24, this.rowH + (event.deltaY < 0 ? 2 : -2)));
		else return this.scrollRows(event.deltaY > 0 ? 2 : -2);
		this.draw();
	}

	private setVelocity(y: number): void {
		const drag = this.drag;
		if (drag?.kind !== 'velocity') return;
		const top = RULER + this.gridH() + 5;
		const v = Math.round(Math.max(0.05, Math.min(1, 1 - (y - top) / (this.velH() - 10))) * 100) / 100;
		for (const i of drag.indices) {
			const n = this.notes[i];
			if (n) this.notes[i] = { ...n, velocity: v };
		}
		drag.changed = true;
		this.velocityTouched = true;
		this.host.readout(`vel ${v.toFixed(2)}`);
		this.draw();
	}

	commit(): void {
		const model = this.host.state.model;
		if (!model?.melody) return;
		this.host.state.refused = undefined;
		// A velocity set by code (a slider) is never written: the whole edit would be refused. A line with
		// `.velocity("...")` keeps it in step with the notes on every write.
		const hasVelocityString = /\.velocity\(\s*["'`]/.test(model.line);
		this.host.post({ type: 'notes', notes: this.notes.map(fitBar), velocity: model.melody.velocityWritable && (this.velocityTouched || hasVelocityString) });
	}
}
