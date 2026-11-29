// strdltn::Clip: the editor tab of one part of a song. A melody part gets a piano roll (keys on the left, the bars of
// the clip, notes in the track color shaded by velocity, a velocity lane under it), a drum part a step sequencer (one
// row per sound, a step grid, and an Euclid ring for the selected row). The host sends the part's model; every gesture
// sends the whole new clip back, and the host writes it into the song as one undoable edit. See "Clip editors" in
// doc/ARCHITECTURE.md.
//
// The piano roll is one canvas (keys, ruler, grid, velocity lane), so a redraw for the playhead is one pass. The step
// grid and the ring are DOM and SVG: few cells, and each takes focus and a tooltip.
import './clip.css';
import type { ClipModel, FromClip, RecordView, ToClip } from '../shared/clipView.ts';
import { keyPitch } from '../shared/midiRecord.ts';
import { degreeToMidi, GRIDS, noteName, type RollNote } from '../shared/pianoroll.ts';
import { cycleChance, type Drums, ringOf, ringSizes, setEuclid, setSteps, STEP_COUNTS, toggleStep } from '../shared/steps.ts';
import { euclid } from '../shared/euclid.ts';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void; getState(): unknown; setState(state: unknown): void };
const vscode = acquireVsCodeApi();
const post = (message: FromClip) => vscode.postMessage(message);

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag: string, attrs: Record<string, string | number> = {}) => {
	const node = document.createElementNS(SVG, tag);
	for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
	return node;
};

// ---- state ---------------------------------------------------------------------------------------------------------

let model: ClipModel | undefined;
/** The piano roll's notes as the hand moves them; the host's model replaces them after each write. */
let notes: RollNote[] = [];
let selected = new Set<number>();
let drums: Drums | undefined;
let selectedRow = 0;
let playing = false;
let clock: { cycle: number; cps: number; at: number } | undefined;
let refused: string | undefined;
/** Steps per cycle the notes snap to. */
let snap = 16;
let snapChosen = false;
let fold = false;
let rowH = 12;
/** The first row shown (rows scroll when they do not fit). */
let scrollRow = 0;
let scrolled = false;
/** The velocities were changed by hand in this tab: writes carry `.velocity(...)` from now on. */
let velocityTouched = false;
/** The recording as the host last sent it; `off` while not armed. */
let record: RecordView = { phase: 'off', overdub: false, input: 'all', inputs: [], notes: [], hits: [], octave: 0 };
const armed = () => record.phase !== 'off';

function now(): number | undefined {
	if (!playing || !clock) return undefined;
	return clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
}

/** Where the playhead is in the clip, in cycles from its first shown cycle. */
function clipPosition(): number | undefined {
	const t = now();
	if (t === undefined || !model) return undefined;
	const length = model.kind === 'drums' ? 1 : model.cycles;
	return (((t - model.from) % length) + length) % length;
}

// ---- page ------------------------------------------------------------------------------------------------------------

const app = document.getElementById('app')!;
const bar = app.appendChild(el('div', 'bar'));
const swatch = bar.appendChild(el('span', 'swatch'));
const title = bar.appendChild(el('span', 'title'));
const song = bar.appendChild(el('span', 'song'));
const tools = bar.appendChild(el('div', 'toolbar'));
bar.appendChild(el('span', 'spacer'));
const recTools = bar.appendChild(el('div', 'toolbar rec-tools'));
const readout = bar.appendChild(el('span', 'readout tabular'));
const message = app.appendChild(el('div', 'message'));
const body = app.appendChild(el('div', 'body'));
const probes = app.appendChild(el('div', 'probes'));
const PROBES = ['bg', 'fg', 'dim', 'bar', 'beat', 'sub', 'shade', 'play', 'solo', 'midi', 'rec', 'keyWhite', 'keyBlack', 'border', 'ghost'] as const;
const probeEls = Object.fromEntries(PROBES.map((name) => [name, probes.appendChild(el('span', `probe-${name}`))])) as Record<(typeof PROBES)[number], HTMLElement>;
let colors = readColors();
setInterval(() => {
	const next = readColors();
	if (JSON.stringify(next) !== JSON.stringify(colors)) {
		colors = next;
		draw();
	}
}, 2000);

function readColors(): Record<(typeof PROBES)[number], string> {
	return Object.fromEntries(PROBES.map((name) => [name, getComputedStyle(probeEls[name]).color])) as Record<(typeof PROBES)[number], string>;
}

/** `rgb(...)`, `#rrggbb`, or `color(srgb r g b)` (what a computed `color-mix` gives, 0 to 1) as numbers 0 to 255. */
function rgb(color: string): [number, number, number, number] {
	const hex = /^#([0-9a-f]{6})$/i.exec(color);
	if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16), 1];
	if (color.startsWith('color(')) {
		const [r = 0.5, g = 0.5, b = 0.5, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
		return [r * 255, g * 255, b * 255, a];
	}
	const parts = (color.match(/[\d.]+/g) ?? ['128', '128', '128']).map(Number);
	return [parts[0] ?? 128, parts[1] ?? 128, parts[2] ?? 128, parts[3] ?? 1];
}

/** `a` over `b` by `t` (0 to 1): the track color mixed into the surface by velocity, as the brief's `color-mix`. */
function mix(a: string, b: string, t: number): string {
	const x = rgb(a);
	const y = rgb(b);
	const c = (i: number) => Math.round(x[i] * t + y[i] * (1 - t));
	return `rgb(${c(0)}, ${c(1)}, ${c(2)})`;
}

const track = () => model?.color ?? '#3794ff';
/** A canvas does not read CSS variables: the theme's font, as the page has it. */
const FONT = getComputedStyle(document.body).fontFamily || 'sans-serif';

// ---- toolbar ---------------------------------------------------------------------------------------------------------

function button(label: string, tip: string, on: boolean, click: () => void, disabled = false): HTMLButtonElement {
	const b = el('button', `tool${on ? ' on' : ''}`, label);
	b.title = tip;
	b.disabled = disabled;
	b.addEventListener('click', click);
	return b;
}

function drawBar(): void {
	if (!model) return;
	app.style.setProperty('--track-color', track());
	swatch.style.background = track();
	title.textContent = model.label || model.name;
	title.title = model.line;
	song.textContent = `${model.song}${model.bank ? `  ${model.bank}` : ''}${model.scale ? `  ${model.scale}` : ''}`;
	tools.replaceChildren();
	const group = (label: string) => tools.appendChild(el('span', 'label', label));
	if (model.kind === 'melody') {
		group('Bars');
		for (const length of model.lengths) tools.appendChild(button(String(length), `Show ${length} bar${length > 1 ? 's' : ''}`, length === model.cycles, () => post({ type: 'length', cycles: length })));
		group('Snap');
		for (const g of GRIDS) tools.appendChild(button(`1/${g}`, `New and moved notes snap to 1/${g} of a bar`, g === snap, () => ((snap = g), (snapChosen = true), drawBar(), draw())));
		tools.appendChild(button('Fold', 'Only the rows that have notes', fold, () => ((fold = !fold), (scrolled = false), drawBar(), draw())));
	} else if (drums) {
		group('Steps');
		for (const count of STEP_COUNTS)
			tools.appendChild(
				button(String(count), `${count} steps a bar`, count === drums.steps, () => commitDrums(setSteps(drums!, count)), !model.editable),
			);
	}
	const lines: string[] = [];
	if (refused) lines.push(`Not written: ${refused}`);
	if (model.reason) lines.push(`Read-only: ${model.reason}. The grid shows what the engine plays.`);
	if (!model.reason && !model.played) lines.push('Play the song once to see what the engine plays beside the string.');
	lines.push(...model.notices.map((n) => n[0].toUpperCase() + n.slice(1) + '.'));
	message.replaceChildren(...lines.map((line, i) => el('div', i === 0 && (refused || model!.reason) ? 'warn' : '', line)));
	message.hidden = !lines.length;
}

// ---- recording -------------------------------------------------------------------------------------------------------
//
// Record: arm, a bar of count-in from the next bar line, then the clip's length is recorded from the MIDI inputs (or the
// computer keyboard: A W S E D F T G Y H U J K, Z and X for the octave) while the song plays. The host keeps the takes
// and writes them; this page shows the count-in and what was heard. Built once and updated in place: the host sends the
// state up to 20 times a second, and a select that is built again closes while it is open.

const recButton = recTools.appendChild(el('button', 'tool rec', 'Rec'));
recButton.title = 'Record: a bar of count-in, then the clip is recorded from MIDI or the computer keyboard while the song plays. Click again to stop and write.';
const overdubButton = recTools.appendChild(el('button', 'tool', 'Overdub'));
overdubButton.title = 'Off: the recording replaces the clip. On: it is added to what is there.';
const inputSelect = recTools.appendChild(el('select', 'input'));
inputSelect.title = 'Which MIDI input to record. The computer keyboard always plays while armed.';
const recStatus = recTools.appendChild(el('span', 'rec-status tabular'));
const midiButton = recTools.appendChild(el('button', 'tool', 'Render .mid'));
midiButton.title = 'Write this part to a MIDI file next to the song';

recButton.addEventListener('click', () => {
	if (!model) return;
	const steps = model.kind === 'drums' ? (drums?.steps ?? 16) : snap;
	post({ type: 'record', on: !armed(), overdub: record.overdub, input: record.input, snap: steps });
});
overdubButton.addEventListener('click', () => post({ type: 'recordOptions', overdub: !record.overdub, input: record.input }));
inputSelect.addEventListener('change', () => post({ type: 'recordOptions', overdub: record.overdub, input: inputSelect.value }));
midiButton.addEventListener('click', () => post({ type: 'renderMidi' }));

function drawRecord(): void {
	recButton.disabled = !model?.editable && !armed();
	recButton.classList.toggle('armed', armed());
	recButton.classList.toggle('recording', record.phase === 'recording');
	recButton.textContent = record.phase === 'recording' ? 'Stop' : armed() ? 'Armed' : 'Rec';
	overdubButton.classList.toggle('on', record.overdub);
	const options = [['all', 'All MIDI inputs'], ['keys', 'Computer keyboard'], ...record.inputs.map((name) => [name, name])];
	if (inputSelect.options.length !== options.length || options.some(([value], i) => inputSelect.options[i]?.value !== value)) {
		inputSelect.replaceChildren(...options.map(([value, label]) => Object.assign(el('option', '', label), { value })));
	}
	inputSelect.value = record.input;
	const keys = `keys octave ${record.octave >= 0 ? '+' : ''}${record.octave} (Z/X)`;
	let status = record.result ?? '';
	if (record.phase === 'waiting') status = record.beats === undefined ? 'armed: waiting for the song' : `armed: count-in in ${Math.max(1, record.beats - 4)} beats`;
	else if (record.phase === 'countIn') status = `count-in ${record.beats ?? ''}`;
	else if (record.phase === 'recording') status = `rec ${Math.round((record.progress ?? 0) * 100)}%, ${record.notes.length + record.hits.length} heard, ${keys}`;
	recStatus.textContent = status;
	recStatus.classList.toggle('counting', record.phase === 'countIn');
	recStatus.classList.toggle('live', record.phase === 'recording');
	app.classList.toggle('recording', record.phase === 'recording');
	markHits();
}

/** The computer keyboard plays notes while a recording is armed. Key repeat and keys with a modifier play nothing. */
const down = new Map<string, number>();
window.addEventListener('keydown', (event) => {
	if (!model || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement)?.tagName === 'SELECT') return;
	const key = event.key.toLowerCase();
	if (!armed()) return;
	if (key === 'z' || key === 'x') {
		post({ type: 'octave', octave: Math.max(-4, Math.min(4, record.octave + (key === 'z' ? -1 : 1))) });
		event.preventDefault();
		return;
	}
	if (event.repeat || down.has(key)) return;
	const pitch = keyPitch(key, record.octave, model.kind);
	if (pitch === undefined) return;
	down.set(key, pitch);
	post({ type: 'key', pitch, on: true });
	event.preventDefault();
});
window.addEventListener('keyup', (event) => {
	const key = event.key.toLowerCase();
	const pitch = down.get(key);
	if (pitch === undefined) return;
	down.delete(key);
	post({ type: 'key', pitch, on: false });
});
window.addEventListener('blur', () => {
	for (const pitch of down.values()) post({ type: 'key', pitch, on: false });
	down.clear();
});

// ---- piano roll ------------------------------------------------------------------------------------------------------

const KEYS = 56;
const RULER = 20;
const VEL = 64;

const roll = el('div', 'roll');
const canvas = roll.appendChild(el('canvas'));
const ctx = canvas.getContext('2d')!;
roll.tabIndex = 0;

const W = () => roll.clientWidth;
const H = () => roll.clientHeight;
const gridW = () => Math.max(1, W() - KEYS);
const gridH = () => Math.max(1, H() - RULER - VEL);

/** The row a note sits in: its pitch for names and numbers, its degree under a scale. */
const degrees = () => model?.melody?.style === 'degrees';
const BLACK = new Set([1, 3, 6, 8, 10]);

/** The engine's notes in row values: MIDI, or the degree that gives that MIDI under the scale. */
function playedRows(): { start: number; length: number; row: number; velocity: number }[] {
	const out: { start: number; length: number; row: number; velocity: number }[] = [];
	for (const p of model?.played ?? []) {
		if (p.pitch === undefined || p.start < -1e-9 || p.start >= (model?.cycles ?? 1)) continue;
		let row: number | undefined = Math.round(p.pitch);
		if (degrees()) {
			const scale = model?.scaleSteps;
			row = undefined;
			if (scale) for (let d = -28; d <= 42; d++) if (degreeToMidi(d, scale) === Math.round(p.pitch)) row = d;
		}
		if (row !== undefined) out.push({ start: p.start, length: p.length, row, velocity: p.velocity ?? 1 });
	}
	return out;
}

/** The engine's notes that the string does not hold: drawn grey. */
function ghosts() {
	return playedRows().filter((p) => !notes.some((n) => Math.abs(n.start - p.start) < 1e-6 && Math.round(n.pitch) === p.row));
}

/** The rows shown, highest first. */
function rows(): number[] {
	const values = [...notes.map((n) => Math.round(n.pitch)), ...playedRows().map((p) => p.row), ...record.notes.map((n) => Math.round(n.pitch))];
	if (fold && values.length) return [...new Set(values)].sort((a, b) => b - a);
	const span = Math.max(degrees() ? 15 : 25, visibleRows());
	let lo = values.length ? Math.min(...values) - 2 : degrees() ? 0 : 48;
	let hi = values.length ? Math.max(...values) + 2 : lo + span - 1;
	while (hi - lo + 1 < span) {
		hi++;
		if (hi - lo + 1 < span) lo--;
	}
	const out: number[] = [];
	for (let v = hi; v >= lo; v--) out.push(v);
	return out;
}

function rowLabel(value: number): string {
	if (!model?.melody) return String(value);
	if (degrees() && model.scaleSteps) {
		// Minor thirds, sixths and sevenths read as flats (C minor: eb, ab, bb), as the scale is spelled.
		const flats = model.scaleSteps.steps.some((s) => s === 3 || s === 8 || s === 10) || /^[a-g]b/i.test(model.scale ?? '');
		return `${value} ${noteName(degreeToMidi(value, model.scaleSteps), flats)}`;
	}
	if (degrees()) return String(value);
	return noteName(value, model.melody.flats);
}

const visibleRows = () => Math.max(1, Math.floor(gridH() / rowH));
const xOf = (t: number) => KEYS + (t / (model?.cycles ?? 1)) * gridW();
const tOf = (x: number) => ((x - KEYS) / gridW()) * (model?.cycles ?? 1);

function rowAtY(y: number, list: number[]): number | undefined {
	const index = Math.floor((y - RULER) / rowH) + scrollRow;
	return list[Math.max(0, Math.min(list.length - 1, index))];
}

function yOfRow(value: number, list: number[]): number | undefined {
	const index = list.indexOf(value);
	if (index < 0) return undefined;
	return RULER + (index - scrollRow) * rowH;
}

function noteAt(x: number, y: number, list: number[]): number | undefined {
	for (let i = notes.length - 1; i >= 0; i--) {
		const n = notes[i];
		const top = yOfRow(Math.round(n.pitch), list);
		if (top === undefined) continue;
		if (y >= top && y < top + rowH && x >= xOf(n.start) && x <= xOf(n.start + n.length)) return i;
	}
	return undefined;
}

function size(target: HTMLCanvasElement, w: number, h: number): void {
	const dpr = window.devicePixelRatio || 1;
	if (target.width !== Math.round(w * dpr) || target.height !== Math.round(h * dpr)) {
		target.width = Math.round(w * dpr);
		target.height = Math.round(h * dpr);
		target.style.width = `${w}px`;
		target.style.height = `${h}px`;
	}
	target.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawRoll(): void {
	if (!model?.melody) return;
	const w = W();
	const h = H();
	size(canvas, w, h);
	const g = ctx;
	g.clearRect(0, 0, w, h);
	const list = rows();
	const shown = visibleRows();
	if (!scrolled) {
		// Centre the notes the first time, and when the rows change by a fold.
		const values = notes.map((n) => list.indexOf(Math.round(n.pitch))).filter((i) => i >= 0);
		const middle = values.length ? (Math.min(...values) + Math.max(...values)) / 2 : list.length / 2;
		scrollRow = Math.max(0, Math.min(list.length - shown, Math.round(middle - shown / 2)));
		scrolled = true;
	}
	scrollRow = Math.max(0, Math.min(Math.max(0, list.length - shown), scrollRow));
	const cycles = model.cycles;
	const gridBottom = RULER + gridH();
	// Rows.
	g.fillStyle = colors.bg;
	g.fillRect(KEYS, RULER, w - KEYS, gridH());
	list.forEach((value, index) => {
		const y = RULER + (index - scrollRow) * rowH;
		if (y + rowH < RULER || y > gridBottom) return;
		const pc = degrees() ? 0 : ((value % 12) + 12) % 12;
		const out = degrees() ? false : BLACK.has(pc);
		if (out) {
			g.fillStyle = colors.shade;
			g.fillRect(KEYS, y, w - KEYS, rowH);
		}
		const root = degrees() ? model!.scaleSteps && ((value % model!.scaleSteps.steps.length) + model!.scaleSteps.steps.length) % model!.scaleSteps.steps.length === 0 : pc === 0;
		if (root) {
			g.fillStyle = colors.bar;
			g.fillRect(KEYS, y + rowH - 1, w - KEYS, 1);
		}
	});
	// Bars, beats and the snap grid.
	for (let step = 0; step <= cycles * snap; step++) {
		const t = step / snap;
		const x = Math.round(xOf(t));
		const isBar = Math.abs(t - Math.round(t)) < 1e-9;
		const isBeat = Math.abs(t * 4 - Math.round(t * 4)) < 1e-9;
		if (!isBar && !isBeat && gridW() / (cycles * snap) < 6) continue;
		g.fillStyle = isBar ? colors.bar : isBeat ? colors.beat : colors.sub;
		g.fillRect(x, RULER, 1, gridH());
	}
	// Ghosts: what the engine plays that the string does not hold.
	g.strokeStyle = colors.ghost;
	g.lineWidth = 1;
	for (const p of ghosts()) {
		const y = yOfRow(p.row, list);
		if (y === undefined || y < RULER - rowH || y > gridBottom) continue;
		g.strokeRect(Math.round(xOf(p.start)) + 0.5, y + 1.5, Math.max(2, xOf(p.start + p.length) - xOf(p.start) - 1), rowH - 3);
	}
	// Notes.
	g.save();
	g.beginPath();
	g.rect(KEYS, RULER, w - KEYS, gridH());
	g.clip();
	notes.forEach((n, i) => {
		const y = yOfRow(Math.round(n.pitch), list);
		if (y === undefined) return;
		const x = xOf(n.start);
		const nw = Math.max(3, xOf(n.start + n.length) - x - 1);
		g.fillStyle = mix(track(), colors.bg, 0.35 + 0.65 * Math.max(0, Math.min(1, n.velocity)));
		roundRect(g, x + 0.5, y + 1, nw, rowH - 2, 2);
		g.fill();
		g.strokeStyle = selected.has(i) ? colors.solo : mix('#000000', track(), 0.35);
		g.lineWidth = selected.has(i) ? 1.5 : 1;
		g.stroke();
		if (n.chance < 1) {
			g.fillStyle = colors.fg;
			g.beginPath();
			g.moveTo(x + 1, y + 1);
			g.lineTo(x + 5, y + 1);
			g.lineTo(x + 1, y + 5);
			g.fill();
		}
		if (nw >= 28 && rowH >= 10) {
			g.fillStyle = '#ffffff';
			g.font = `9px ${FONT}`;
			g.fillText(rowLabel(Math.round(n.pitch)), x + 4, y + rowH - 3);
		}
	});
	// What the recording heard so far, in the MIDI color, over the clip.
	for (const n of record.notes) {
		const y = yOfRow(Math.round(n.pitch), list);
		if (y === undefined) continue;
		const x = xOf(n.start);
		g.fillStyle = mix(colors.midi, colors.bg, 0.4 + 0.6 * n.velocity);
		roundRect(g, x + 0.5, y + 1, Math.max(3, xOf(n.start + n.length) - x - 1), rowH - 2, 2);
		g.fill();
		g.strokeStyle = colors.rec;
		g.lineWidth = 1.5;
		g.stroke();
	}
	g.restore();
	// Keys.
	list.forEach((value, index) => {
		const y = RULER + (index - scrollRow) * rowH;
		if (y + rowH < RULER || y > gridBottom) return;
		const pc = ((value % 12) + 12) % 12;
		const black = !degrees() && BLACK.has(pc);
		g.fillStyle = colors.keyWhite;
		g.fillRect(0, y, KEYS - 1, rowH);
		if (black) {
			g.fillStyle = colors.keyBlack;
			g.fillRect(0, y, 34, rowH);
		}
		g.fillStyle = colors.border;
		g.fillRect(0, y + rowH - 1, KEYS - 1, 1);
		if (notes.some((n) => Math.round(n.pitch) === value)) {
			g.fillStyle = track();
			g.fillRect(KEYS - 4, y, 3, rowH);
		}
		const label = degrees() || pc === 0 || fold;
		if (label && rowH >= 9) {
			g.fillStyle = black ? colors.keyWhite : colors.keyBlack;
			g.font = `9.5px ${FONT}`;
			g.fillText(rowLabel(value), black ? 37 : 3, y + rowH - 3);
		}
	});
	g.fillStyle = colors.bg;
	g.fillRect(0, gridBottom, w, h - gridBottom);
	// Ruler.
	g.fillStyle = colors.shade;
	g.fillRect(0, 0, w, RULER);
	g.fillStyle = colors.fg;
	g.font = `10px ${FONT}`;
	for (let b = 0; b < cycles; b++) {
		const x = Math.round(xOf(b));
		g.fillRect(x, 4, 1, RULER - 4);
		g.fillText(String(model.from + b + 1), x + 4, 13);
		for (let beat = 1; beat < 4; beat++) g.fillRect(Math.round(xOf(b + beat / 4)), RULER - 5, 1, 5);
	}
	// Velocity lane.
	const top = gridBottom + 1;
	g.fillStyle = colors.border;
	g.fillRect(0, gridBottom, w, 1);
	g.fillStyle = colors.dim;
	g.font = `10px ${FONT}`;
	g.fillText('Velocity', 6, top + 14);
	const laneH = VEL - 10;
	notes.forEach((n, i) => {
		const x = Math.round(xOf(n.start)) + 0.5;
		const v = Math.max(0, Math.min(1, n.velocity));
		const y = top + 4 + laneH * (1 - v);
		const color = mix(track(), colors.bg, 0.35 + 0.65 * v);
		g.strokeStyle = color;
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(x, top + 4 + laneH);
		g.lineTo(x, y);
		g.stroke();
		g.fillStyle = selected.has(i) ? colors.solo : color;
		g.beginPath();
		g.arc(x, y, 2.5, 0, Math.PI * 2);
		g.fill();
	});
	// Playhead.
	const position = clipPosition();
	if (position !== undefined) {
		const x = Math.round(xOf(position)) + 0.5;
		g.strokeStyle = colors.play;
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(x, 0);
		g.lineTo(x, h);
		g.stroke();
		g.fillStyle = colors.play;
		g.beginPath();
		g.moveTo(x - 4, 0);
		g.lineTo(x + 4, 0);
		g.lineTo(x, 7);
		g.fill();
	}
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
	g.beginPath();
	g.moveTo(x + r, y);
	g.arcTo(x + w, y, x + w, y + h, r);
	g.arcTo(x + w, y + h, x, y + h, r);
	g.arcTo(x, y + h, x, y, r);
	g.arcTo(x, y, x + w, y, r);
	g.closePath();
}

type Drag =
	| { kind: 'move'; x0: number; y0: number; originals: Map<number, RollNote>; changed: boolean }
	| { kind: 'resize'; index: number; changed: boolean }
	| { kind: 'velocity'; indices: number[]; changed: boolean }
	| undefined;
let drag: Drag;

const local = (event: PointerEvent | MouseEvent) => {
	const rect = canvas.getBoundingClientRect();
	return { x: event.clientX - rect.left, y: event.clientY - rect.top };
};
const snapT = (t: number) => Math.round(t * snap) / snap;
const floorT = (t: number) => Math.floor(t * snap + 1e-9) / snap;
/** A note ends at its bar line: one cycle of `< >` ends there. */
const fitBar = (n: RollNote): RollNote => ({ ...n, length: Math.max(1 / 64, Math.min(n.length, Math.floor(n.start + 1e-9) + 1 - n.start)) });

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
	roll.focus();
	if (!model?.melody || !model.editable) return;
	const { x, y } = local(event);
	const list = rows();
	const gridBottom = RULER + gridH();
	if (y > gridBottom) {
		// The velocity lane: the stem nearest the pointer, with every note that starts with it (a chord has one velocity).
		let best: number | undefined;
		let distance = 6;
		notes.forEach((n, i) => {
			const d = Math.abs(xOf(n.start) - x);
			if (d < distance || (d === distance && selected.has(i))) (best = i), (distance = d);
		});
		if (best === undefined || !model.melody.velocityWritable) return;
		const start = notes[best].start;
		const indices = notes.map((n, i) => (Math.abs(n.start - start) < 1e-9 ? i : -1)).filter((i) => i >= 0);
		drag = { kind: 'velocity', indices, changed: false };
		setVelocity(y);
		canvas.setPointerCapture(event.pointerId);
		return;
	}
	if (y < RULER || x < KEYS) return;
	const hit = noteAt(x, y, list);
	if (event.button === 2) {
		if (hit === undefined) return;
		const order = [1, 0.75, 0.5, 0.25];
		const index = order.findIndex((c) => Math.abs(c - notes[hit].chance) < 1e-6);
		notes[hit] = { ...notes[hit], chance: order[(index + 1) % order.length] };
		draw();
		return commitNotes();
	}
	if (hit !== undefined) {
		if (event.shiftKey) selected.has(hit) ? selected.delete(hit) : selected.add(hit);
		else if (!selected.has(hit)) selected = new Set([hit]);
		const n = notes[hit];
		if (x > xOf(n.start + n.length) - 6) drag = { kind: 'resize', index: hit, changed: false };
		else drag = { kind: 'move', x0: x, y0: y, originals: new Map([...selected].map((i) => [i, { ...notes[i] }])), changed: false };
	} else {
		const pitch = rowAtY(y, list);
		if (pitch === undefined) return;
		const start = Math.max(0, Math.min(model.cycles - 1 / snap, floorT(tOf(x))));
		const same = notes.every((n) => n.velocity === notes[0]?.velocity) ? (notes[0]?.velocity ?? 1) : 1;
		notes.push(fitBar({ start, length: 1 / snap, pitch, velocity: same, chance: 1 }));
		selected = new Set([notes.length - 1]);
		drag = { kind: 'resize', index: notes.length - 1, changed: true };
	}
	canvas.setPointerCapture(event.pointerId);
	draw();
});

canvas.addEventListener('pointermove', (event) => {
	const { x, y } = local(event);
	if (!drag) {
		if (!model?.editable || !model.melody) return;
		const hit = noteAt(x, y, rows());
		canvas.style.cursor = hit !== undefined && x > xOf(notes[hit].start + notes[hit].length) - 6 ? 'ew-resize' : hit !== undefined ? 'move' : y > RULER + gridH() ? 'ns-resize' : 'crosshair';
		return;
	}
	if (drag.kind === 'velocity') return setVelocity(y);
	if (drag.kind === 'resize') {
		const n = notes[drag.index];
		const end = Math.max(n.start + 1 / snap, snapT(tOf(x)));
		const next = fitBar({ ...n, length: end - n.start });
		if (Math.abs(next.length - n.length) > 1e-9) (notes[drag.index] = next), (drag.changed = true);
		return draw();
	}
	const list = rows();
	const dt = snapT(tOf(x) - tOf(drag.x0));
	const from = rowAtY(drag.y0, list);
	const to = rowAtY(y, list);
	const dp = from === undefined || to === undefined ? 0 : to - from;
	for (const [i, original] of drag.originals) {
		const start = Math.max(0, Math.min(model!.cycles - original.length, original.start + dt));
		const next = fitBar({ ...original, start, pitch: original.pitch + dp });
		if (next.start !== notes[i].start || next.pitch !== notes[i].pitch) drag.changed = true;
		notes[i] = next;
	}
	draw();
});

canvas.addEventListener('pointerup', () => {
	const done = drag;
	drag = undefined;
	if (done?.changed) commitNotes();
});

canvas.addEventListener(
	'wheel',
	(event) => {
		if (!model?.melody) return;
		event.preventDefault();
		if (event.altKey) {
			rowH = Math.max(8, Math.min(24, rowH + (event.deltaY < 0 ? 2 : -2)));
		} else scrollRow += event.deltaY > 0 ? 2 : -2;
		draw();
	},
	{ passive: false },
);

function setVelocity(y: number): void {
	if (drag?.kind !== 'velocity') return;
	const top = RULER + gridH() + 5;
	const v = Math.round(Math.max(0.05, Math.min(1, 1 - (y - top) / (VEL - 10))) * 100) / 100;
	for (const i of drag.indices) notes[i] = { ...notes[i], velocity: v };
	drag.changed = true;
	velocityTouched = true;
	readout.textContent = `vel ${v.toFixed(2)}`;
	draw();
}

roll.addEventListener('keydown', (event) => {
	if (!model?.melody || !model.editable) return;
	if ((event.key === 'a' || event.key === 'A') && (event.ctrlKey || event.metaKey)) {
		selected = new Set(notes.map((_, i) => i));
		event.preventDefault();
		return draw();
	}
	if (!selected.size) return;
	if (event.key === 'Delete' || event.key === 'Backspace') {
		notes = notes.filter((_, i) => !selected.has(i));
		selected = new Set();
	} else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
		const by = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey && !degrees() ? 12 : 1);
		for (const i of selected) notes[i] = { ...notes[i], pitch: notes[i].pitch + by };
	} else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
		const by = (event.key === 'ArrowRight' ? 1 : -1) / snap;
		for (const i of selected) notes[i] = fitBar({ ...notes[i], start: Math.max(0, Math.min(model.cycles - notes[i].length, notes[i].start + by)) });
	} else return;
	event.preventDefault();
	draw();
	commitNotes();
});

function commitNotes(): void {
	if (!model?.melody) return;
	refused = undefined;
	// A velocity set by code (a slider) is never written: the whole edit would be refused.
	post({ type: 'notes', notes: notes.map(fitBar), velocity: model.melody.velocityWritable && (velocityTouched || hasVelocityString()) });
}

/** The line has `.velocity("...")`: its slots follow the notes, so every write keeps it in step. */
function hasVelocityString(): boolean {
	return /\.velocity\(\s*["'`]/.test(model?.line ?? '');
}

// ---- step sequencer --------------------------------------------------------------------------------------------------

const seq = el('div', 'seq');
const grid = seq.appendChild(el('div', 'grid'));
const ringPanel = seq.appendChild(el('div', 'ring-panel'));
let cells: HTMLElement[][] = [];
let lastStep = -1;

function drawSeq(): void {
	if (!model || !drums) return;
	grid.replaceChildren();
	cells = [];
	const editable = model.editable;
	grid.style.setProperty('--cell', drums.steps > 16 ? '18px' : '22px');
	drums.rows.forEach((row, r) => {
		const line = grid.appendChild(el('div', `row${r === selectedRow ? ' selected' : ''}`));
		const head = line.appendChild(el('button', 'head'));
		head.appendChild(el('span', 'led'));
		head.appendChild(el('span', 'sound', row.sound));
		if (model!.bank) head.appendChild(el('span', 'bank', model!.bank));
		head.title = `${row.sound}${model!.bank ? ` (${model!.bank})` : ''}: select for the Euclid ring`;
		head.addEventListener('click', () => {
			selectedRow = r;
			drawSeq();
		});
		const strip = line.appendChild(el('div', 'cells'));
		const rowCells: HTMLElement[] = [];
		row.hits.forEach((h, s) => {
			const cell = strip.appendChild(el('button', 'cell'));
			if (s % 4 === 0 && s) cell.classList.add('group');
			if (s % Math.max(1, drums!.steps / 4) === 0) cell.classList.add('beat');
			if (h > 0) cell.classList.add('on');
			if (h > 0 && h < 1) cell.classList.add('chance');
			cell.style.setProperty('--v', String(h));
			cell.title = `${row.sound} step ${s + 1}${h > 0 ? (h < 1 ? `: plays ${Math.round(h * 100)}% of the time` : ': on') : ''}${editable ? '. Click: on/off, right-click: chance' : ''}`;
			cell.disabled = !editable;
			cell.addEventListener('click', () => commitDrums(toggleStep(drums!, r, s)));
			cell.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				if (editable) commitDrums(cycleChance(drums!, r, s));
			});
			rowCells.push(cell);
		});
		cells.push(rowCells);
	});
	if (!drums.rows.length) grid.appendChild(el('div', 'empty', 'No sounds to show.'));
	markHits();
	drawRing();
	lastStep = -1;
}

/** Steps the recording heard, outlined in the step grid. */
function markHits(): void {
	for (const row of cells) for (const cell of row) cell.classList.remove('rec');
	for (const hit of record.hits) cells[hit.row]?.[hit.step]?.classList.add('rec');
}

function commitDrums(next: Drums): void {
	drums = next;
	refused = undefined;
	drawBar();
	drawSeq();
	post({ type: 'drums', drums: next });
}

// The ring: the selected row as dots on a circle, its hits joined by a polygon, and knobs for k, n and r.
const RING = 160;
const R = 64;
const ringSvg = svgEl('svg', { viewBox: `0 0 ${RING} ${RING}`, width: RING, height: RING, class: 'ring' });
ringPanel.appendChild(ringSvg);
const knobs = ringPanel.appendChild(el('div', 'knobs'));
const ringPill = ringPanel.appendChild(el('span', 'pill', 'Euclid'));
let needle: SVGLineElement | undefined;

function drawRing(): void {
	ringSvg.replaceChildren();
	knobs.replaceChildren();
	if (!drums || !drums.rows[selectedRow]) return;
	const ring = ringOf(drums, selectedRow);
	ringPill.classList.toggle('on', ring.euclid);
	ringPill.title = ring.euclid ? `Written as ${drums.rows[selectedRow].sound}(${ring.k},${ring.n}${ring.r ? `,${ring.r}` : ''})` : 'Plain steps: turn a knob to make it an Euclid rhythm';
	// A row that is no Euclid rhythm shows its own hits on the whole grid; the knobs then start from its hit count.
	const plain = !ring.euclid && ring.n === drums.steps && ring.r === 0;
	const pattern = plain ? drums.rows[selectedRow].hits.map((h) => h > 0) : euclid(ring.k, ring.n, ring.r);
	const points = pattern.map((_, i) => {
		const angle = (i / pattern.length) * Math.PI * 2 - Math.PI / 2;
		return [RING / 2 + R * Math.cos(angle), RING / 2 + R * Math.sin(angle)] as const;
	});
	const hits = points.filter((_, i) => pattern[i]);
	if (hits.length > 2) ringSvg.appendChild(svgEl('polygon', { points: hits.map((p) => p.join(',')).join(' '), class: 'ring-shape' }));
	ringSvg.appendChild(svgEl('circle', { cx: RING / 2, cy: RING / 2, r: R, class: 'ring-track' }));
	ringSvg.appendChild(svgEl('line', { x1: RING / 2, y1: RING / 2 - R - 4, x2: RING / 2, y2: RING / 2 - R - 9, class: 'ring-tick' }));
	points.forEach((p, i) => {
		const dot = svgEl('circle', { cx: p[0], cy: p[1], r: pattern[i] ? 4.5 : 2.5, class: pattern[i] ? 'ring-hit' : 'ring-dot' });
		ringSvg.appendChild(dot);
	});
	needle = svgEl('line', { x1: RING / 2, y1: RING / 2, x2: RING / 2, y2: RING / 2 - R + 8, class: 'ring-needle' }) as SVGLineElement;
	needle.style.display = 'none';
	ringSvg.appendChild(needle);
	const editable = !!model?.editable;
	const sizes = ringSizes(drums.steps);
	const write = (k: number, n: number, r: number) => commitDrums(setEuclid(drums!, selectedRow, k, n, r));
	knobs.append(
		knob('hits', ring.k, 0, ring.n, (v) => write(v, ring.n, ring.r), editable),
		knob('steps', ring.n, sizes[0] ?? 1, sizes[sizes.length - 1] ?? drums.steps, (v) => {
			// Only step counts that divide the grid: `bd(5,12)` cannot be drawn on 16 steps.
			const n = sizes.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), sizes[0]);
			write(Math.min(ring.k, n), n, ring.r % n);
		}, editable, sizes),
		knob('rotate', ring.r, 0, Math.max(0, ring.n - 1), (v) => write(ring.k, ring.n, v), editable),
	);
}

/** A knob in the look of the Devices view: vertical drag, wheel, arrows; the value is written when the hand lets go. */
function knob(name: string, value: number, min: number, max: number, set: (value: number) => void, enabled: boolean, values?: number[]): HTMLElement {
	const cell = el('div', `knob-cell${enabled ? '' : ' disabled'}`);
	cell.tabIndex = enabled ? 0 : -1;
	cell.setAttribute('role', 'slider');
	cell.setAttribute('aria-label', name);
	cell.title = `${name}: drag up or down, wheel or arrows`;
	const svg = svgEl('svg', { viewBox: '0 0 44 44', width: 36, height: 36, class: 'knob-svg' });
	svg.appendChild(svgEl('path', { d: arc(135, 405), class: 'knob-track' }));
	const progress = svgEl('path', { class: 'knob-arc' });
	svg.appendChild(progress);
	svg.appendChild(svgEl('circle', { cx: 22, cy: 22, r: 12.5, class: 'knob-cap' }));
	cell.appendChild(svg);
	const label = cell.appendChild(el('span', 'kname', name));
	const out = cell.appendChild(el('span', 'kvalue tabular', String(value)));
	let current = value;
	const list = values ?? Array.from({ length: max - min + 1 }, (_, i) => min + i);
	const show = (v: number) => {
		const index = Math.max(0, list.indexOf(v));
		const norm = list.length > 1 ? index / (list.length - 1) : 0;
		progress.setAttribute('d', arc(135, 135 + norm * 270));
		out.textContent = String(v);
	};
	show(value);
	const step = (by: number) => {
		const index = Math.max(0, Math.min(list.length - 1, list.indexOf(current) + by));
		current = list[index];
		show(current);
	};
	label.title = name;
	if (!enabled) return cell;
	let y0: number | undefined;
	let index0 = 0;
	cell.addEventListener('pointerdown', (event) => {
		y0 = event.clientY;
		index0 = Math.max(0, list.indexOf(current));
		cell.setPointerCapture(event.pointerId);
		cell.classList.add('dragging');
	});
	cell.addEventListener('pointermove', (event) => {
		if (y0 === undefined) return;
		const index = Math.max(0, Math.min(list.length - 1, index0 + Math.round((y0 - event.clientY) / (event.shiftKey ? 24 : 8))));
		current = list[index];
		show(current);
	});
	cell.addEventListener('pointerup', () => {
		y0 = undefined;
		cell.classList.remove('dragging');
		if (current !== value) set(current);
	});
	cell.addEventListener(
		'wheel',
		(event) => {
			event.preventDefault();
			step(event.deltaY < 0 ? 1 : -1);
			clearTimeout(wheelTimer);
			wheelTimer = setTimeout(() => current !== value && set(current), 350);
		},
		{ passive: false },
	);
	cell.addEventListener('keydown', (event) => {
		if (event.key === 'ArrowUp' || event.key === 'ArrowRight') step(1);
		else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') step(-1);
		else return;
		event.preventDefault();
		if (current !== value) set(current);
	});
	return cell;
}
let wheelTimer: ReturnType<typeof setTimeout> | undefined;

function arc(from: number, to: number): string {
	if (to - from < 0.5) return '';
	const p = (deg: number) => [22 + 17 * Math.cos((deg * Math.PI) / 180), 22 + 17 * Math.sin((deg * Math.PI) / 180)];
	const [x1, y1] = p(from);
	const [x2, y2] = p(to);
	return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A 17 17 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** The current step lights its column, and the ring's needle points at it. */
function tickSeq(): void {
	if (!drums) return;
	const position = clipPosition();
	const stepNow = position === undefined ? -1 : Math.floor(position * drums.steps + 1e-9);
	if (needle) {
		needle.style.display = position === undefined ? 'none' : '';
		if (position !== undefined) needle.setAttribute('transform', `rotate(${position * 360} ${RING / 2} ${RING / 2})`);
	}
	if (stepNow === lastStep) return;
	for (const row of cells) {
		row[lastStep]?.classList.remove('now');
		row[stepNow]?.classList.add('now');
	}
	drums.rows.forEach((row, r) => {
		const led = grid.children[r]?.querySelector('.led');
		led?.classList.toggle('lit', stepNow >= 0 && row.hits[stepNow] > 0);
	});
	lastStep = stepNow;
}

// ---- drawing and messages --------------------------------------------------------------------------------------------

function draw(): void {
	if (model?.kind === 'melody') drawRoll();
}

function render(): void {
	if (!model) return;
	if (model.kind === 'melody') {
		if (seq.parentElement) seq.remove();
		if (!roll.parentElement) body.appendChild(roll);
	} else {
		if (roll.parentElement) roll.remove();
		if (!seq.parentElement) body.appendChild(seq);
	}
	drawBar();
	drawRecord();
	if (model.kind === 'melody') draw();
	else drawSeq();
}

let frame = 0;
function loop(): void {
	cancelAnimationFrame(frame);
	if (!playing) return;
	frame = requestAnimationFrame(() => {
		const position = clipPosition();
		if (position !== undefined && model) {
			const at = model.from + position;
			readout.textContent = `${Math.floor(at) + 1}.${Math.floor((at % 1) * 4) + 1}`;
		}
		if (model?.kind === 'melody') drawRoll();
		else tickSeq();
		loop();
	});
}

new ResizeObserver(() => draw()).observe(body);

function report(): void {
	const position = clipPosition();
	post({
		type: 'state',
		kind: model?.kind ?? 'melody',
		editable: !!model?.editable,
		notes: notes.length,
		rows: drums?.rows.length ?? 0,
		steps: drums?.steps ?? 0,
		hits: drums?.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0) ?? 0,
		played: model?.played?.length ?? 0,
		ghosts: model?.kind === 'melody' ? ghosts().length : 0,
		...(position === undefined ? {} : { playhead: Math.round(position * 1000) / 1000 }),
		width: body.clientWidth,
		height: body.clientHeight,
	});
}

window.addEventListener('message', (event: MessageEvent<ToClip>) => {
	const m = event.data;
	switch (m.type) {
		case 'model': {
			const before = new Set([...selected].map((i) => notes[i] && `${notes[i].start}:${notes[i].pitch}`));
			const kindChanged = model?.kind !== m.model.kind || model?.cycles !== m.model.cycles;
			model = m.model;
			if (model.melody) {
				notes = model.melody.notes.map((n) => ({ ...n }));
				selected = new Set(notes.map((n, i) => (before.has(`${n.start}:${n.pitch}`) ? i : -1)).filter((i) => i >= 0));
				// The line's own subdivision, or a sixteenth for an empty clip.
				if (!snapChosen) snap = notes.length ? model.melody.grid : 16;
			}
			if (model.drums) {
				drums = model.drums;
				selectedRow = Math.min(selectedRow, Math.max(0, drums.rows.length - 1));
			}
			if (kindChanged) scrolled = false;
			render();
			return;
		}
		case 'clock':
			clock = { cycle: m.cycle, cps: m.cps, at: m.at };
			return;
		case 'playing':
			playing = m.on;
			if (!m.on) {
				clock = undefined;
				readout.textContent = '';
				draw();
				tickSeq();
			}
			loop();
			return;
		case 'refused':
			refused = m.reason;
			drawBar();
			return;
		case 'report':
			requestAnimationFrame(() => report());
			return;
		case 'record':
			record = m.view;
			drawRecord();
			draw();
			return;
	}
});

window.addEventListener('error', (event) => post({ type: 'log', message: `error: ${event.message}` }));
post({ type: 'ready' });
