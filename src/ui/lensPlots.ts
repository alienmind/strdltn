// The pictures of what a pattern function did, one per face (src/shared/rack/faces.ts), from the notes the engine
// played before and after the call. The notes before stand faint or in outline, the notes after in the track color.
import {
	cables, changedCycles, fates, hapAt, type LensData, type LensHap, numbers, pieces, pitchClasses, rowsOf, within,
} from '../shared/rack/lens.ts';
import type { Face } from '../shared/rack/faces.ts';
import { roundRect } from './canvas.ts';
import { drawFade } from './fadePlot.ts';
import { drawKeyboards } from './keyboard.ts';
import { cellOf, COUNT, NAMES, PAD, ringOf, SCALE } from './lensFrame.ts';
import { area, beginPlot, brackets, dot, faded, ghostLine, glowLine, gridAt, label, node, noteBlock, type NoteLook, type Plot, polyline } from './plot.ts';

/** The tallest a row of notes gets: one sound is a row, not a wall. */
const ROW = 26;
/** The thinnest block of a note: many rows overlap a little rather than thin to hairlines. */
const LEAST = 5;

/** Where a time stands across the plot, for a window of `cycles`, after `left` pixels. */
const across = (plot: Plot, cycles: number, left = PAD) => (t: number) => left + (t / cycles) * (plot.width - left - PAD);

/** A line at each beat while they are not too close, and a stronger one at each cycle. */
function gridLines(plot: Plot, cycles: number, x: (t: number) => number): void {
	const beats = cycles <= 2 ? 4 : 1;
	const lines = Array.from({ length: cycles * beats - 1 }, (_, i) => i + 1);
	gridAt(plot, lines.filter((i) => i % beats).map((i) => x(i / beats)));
	gridAt(plot, lines.filter((i) => i % beats === 0).map((i) => x(i / beats)), [], faded(plot.text, 0.45));
}

interface LaneBox {
	x: (t: number) => number;
	top: number;
	height: number;
	row: ReturnType<typeof rowsOf>;
}

/** The rows of a lane, no taller than `ROW` and in the middle of its box. */
function rowPlace(box: LaneBox, hap: LensHap): { y: number; h: number; floor: number } {
	const { row, rows } = box.row(hap);
	const h = Math.min(ROW, box.height / rows);
	const floor = box.top + (box.height + h * rows) / 2;
	return { y: floor - (row + 1) * h, h, floor };
}

/** The notes of a lane as blocks on rows, brighter the louder. */
function lane(plot: Plot, haps: readonly LensHap[], box: LaneBox, color: string, look: NoteLook = 'full'): void {
	for (const hap of haps) {
		const { y, h } = rowPlace(box, hap);
		const left = box.x(hap.b);
		const tall = Math.max(LEAST, h - 2);
		noteBlock(plot, { x: left, y: Math.min(box.top + box.height - tall, y + (h - tall) / 2), w: box.x(hap.e) - left - 1.5, h: tall }, color, look, Math.min(1, Math.max(0.25, hap.g ?? 1)));
	}
}

/** Two lanes, the notes before over the notes after; `between` pixels are left for the cables. */
function lanes(plot: Plot, data: LensData, cycles: number, between = 10): LaneBox {
	const x = across(plot, cycles, NAMES);
	gridLines(plot, cycles, x);
	const height = (plot.height - 2 * PAD - between) / 2;
	const [before, after] = [within(data.before, cycles), within(data.after, cycles)];
	const row = rowsOf(before, after);
	const top = { x, top: PAD, height, row };
	const bottom = { x, top: PAD + height + between, height, row };
	label(plot, 'in', 5, top.top + height / 2, { base: 'middle', bold: true });
	label(plot, 'out', 5, bottom.top + height / 2, { base: 'middle', bold: true, color: plot.line });
	lane(plot, before, top, plot.text, 'faint');
	lane(plot, after, bottom, plot.line);
	return bottom;
}

function drawCables(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const between = Math.min(46, plot.height * 0.34);
	const bottom = lanes(plot, data, cycles, between);
	const { g } = plot;
	const [top, end] = [bottom.top - between, bottom.top];
	for (const cable of cables(data, cycles)) {
		if (cable.from === undefined) continue;
		const [from, to] = [bottom.x(cable.from) + 2, bottom.x(cable.to) + 2];
		const moved = Math.abs(cable.from - cable.to) > 1e-4;
		g.beginPath();
		g.moveTo(from, top);
		g.bezierCurveTo(from, top + between * 0.6, to, end - between * 0.6, to, end);
		if (moved) {
			g.strokeStyle = faded(plot.mark, 0.2);
			g.lineWidth = 5;
			g.stroke();
		}
		g.strokeStyle = moved ? plot.mark : faded(plot.text, 0.5);
		g.lineWidth = moved ? 1.75 : 1;
		g.stroke();
		dot(g, from, top, 1.75, moved ? plot.mark : plot.text);
		dot(g, to, end, 1.75, moved ? plot.mark : plot.text);
	}
}

/** Where the pattern of `restart` or `reset` starts the notes again: a line with a flag. */
function drawStarts(plot: Plot, starts: readonly LensHap[], x: (t: number) => number, top: number, height: number): void {
	const { g } = plot;
	for (const start of starts) {
		if (start.v === 0 || ['f', 'false', '0'].includes(start.l)) continue;
		const left = x(start.b);
		g.fillStyle = plot.mark;
		g.fillRect(left - 0.75, top, 1.5, height);
		g.beginPath();
		g.moveTo(left, top);
		g.lineTo(left + 6, top + 3);
		g.lineTo(left, top + 6);
		g.fill();
	}
}

function drawCycles(plot: Plot, data: LensData, at?: number): void {
	const { g, width, height } = plot;
	const changed = changedCycles(data);
	const row = rowsOf(data.after);
	const first = data.base ?? 0;
	changed.forEach((on, c) => {
		const box = cellOf(c, changed.length, width, height);
		const plays = at !== undefined && Math.floor(at) === c;
		g.fillStyle = on || plays ? faded(plot.line, plays ? 0.3 : 0.16) : faded(plot.grid, 0.5);
		roundRect(g, box.x, box.y, box.w, box.h, 3);
		g.fill();
		const notes = data.after.filter((n) => n.b >= c - 1e-4 && n.b < c + 1 - 1e-4).map((n) => ({ ...n, e: Math.min(n.e, c + 1) }));
		const x = (t: number) => box.x + 4 + (t - c) * (box.w - 7);
		lane(plot, notes, { x, top: box.y + 13, height: box.h - 16, row }, on ? plot.line : plot.text, on ? 'full' : 'faint');
		drawStarts(plot, (data.control ?? []).filter((s) => s.b >= c - 1e-4 && s.b < c + 1 - 1e-4), x, box.y + 12, box.h - 14);
		label(plot, String(first + c + 1), box.x + 5, box.y + 3, { bold: true, color: on ? plot.mark : plot.text });
		// The cycles the call changed stand in brackets.
		if (on) brackets(plot, box, plot.mark);
	});
}

function drawStereo(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const x = across(plot, cycles, NAMES);
	gridLines(plot, cycles, x);
	const mid = plot.height / 2;
	gridAt(plot, [], [mid], faded(plot.text, 0.6));
	const haps = within(data.after, cycles);
	const row = rowsOf(haps);
	const half = mid - PAD - 3;
	// Left over the line, right under it, a note in the middle on both.
	lane(plot, haps.filter((h) => (h.pan ?? 0.5) <= 0.5), { x, top: PAD, height: half, row }, plot.line);
	lane(plot, haps.filter((h) => (h.pan ?? 0.5) >= 0.5), { x, top: mid + 3, height: half, row }, plot.mark);
	label(plot, 'L', 8, mid / 2, { base: 'middle', bold: true, size: 11, color: plot.line });
	label(plot, 'R', 8, mid * 1.5, { base: 'middle', bold: true, size: 11, color: plot.mark });
}

function drawLayers(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const found = fates(data, cycles);
	const box = { x, top: PAD, height: plot.height - 2 * PAD, row: rowsOf(found.map((f) => f.hap)) };
	for (const { hap, fate } of found) {
		const { rows, row } = box.row(hap);
		const h = box.height / rows;
		const tall = Math.max(3, (h - 3) * Math.min(1, Math.max(0.08, hap.g ?? 0.9)));
		const block = { x: x(hap.b), y: box.top + box.height - row * h - tall, w: x(hap.e) - x(hap.b) - 1.5, h: tall };
		// The notes that were there are grey, the copies in color, so the layers read apart.
		if (fate === 'gone') noteBlock(plot, block, plot.text, 'hollow');
		else if (fate === 'kept') noteBlock(plot, block, plot.text, 'faint');
		else {
			// Copies that ring on lie over each other: a gap around each keeps them apart.
			plot.g.fillStyle = plot.well;
			plot.g.fillRect(block.x - 1.5, block.y - 1.5, block.w + 3, block.h + 1.5);
			noteBlock(plot, block, plot.line, 'full', 0.45 + 0.55 * Math.min(1, hap.g ?? 1));
		}
	}
}

function drawDice(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const { width, height } = plot;
	const found = fates(data, cycles);
	const row = rowsOf(found.map((f) => f.hap));
	// A line per cycle: the same place in the bar stands in one column, so the dice show down it.
	const h = (height - 2 * PAD) / cycles;
	for (let c = 0; c < cycles; c++) {
		const x = (t: number) => PAD + COUNT + (t - c) * (width - 2 * PAD - COUNT);
		const box = { x, top: PAD + c * h + 1, height: h - 3, row };
		const of = (fate: string) => found.filter((f) => f.fate === fate && f.hap.b >= c - 1e-4 && f.hap.b < c + 1 - 1e-4).map((f) => ({ ...f.hap, e: Math.min(f.hap.e, c + 1) }));
		label(plot, String((data.base ?? 0) + c + 1), PAD - 2, PAD + (c + 0.5) * h, { base: 'middle', bold: true, most: COUNT });
		lane(plot, of('kept'), box, plot.line);
		lane(plot, [...of('changed'), ...of('added')], box, plot.mark);
		lane(plot, of('gone'), box, plot.text, 'hollow');
		if (c) gridAt(plot, [], [PAD + c * h - 1]);
	}
}

function drawRing(plot: Plot, data: LensData): void {
	const { g, width, height } = plot;
	const { cx, cy, outer, inner } = ringOf(width, height);
	const point = (t: number, r: number) => [cx + Math.cos(t * 2 * Math.PI - Math.PI / 2) * r, cy + Math.sin(t * 2 * Math.PI - Math.PI / 2) * r] as const;
	g.lineWidth = 1;
	g.strokeStyle = faded(plot.text, 0.4);
	for (const r of [inner, outer]) {
		g.beginPath();
		g.arc(cx, cy, r, 0, 2 * Math.PI);
		g.stroke();
	}
	// Sixteen ticks around, longer at each beat.
	for (let i = 0; i < 16; i++) {
		g.strokeStyle = i % 4 ? plot.grid : plot.text;
		polyline(g, [point(i / 16, outer + 3), point(i / 16, outer + (i % 4 ? 5 : 8))]);
	}
	const after = within(data.after, 1);
	// The notes joined in their order: the shape of the rhythm.
	if (after.length > 1) {
		const shape = [...after, after[0] ?? { b: 0 }].map((hap) => point(hap.b, outer));
		const wash = g.createRadialGradient(cx, cy, 0, cx, cy, outer);
		wash.addColorStop(0, faded(plot.line, 0.05));
		wash.addColorStop(1, faded(plot.line, 0.4));
		g.fillStyle = wash;
		g.beginPath();
		for (const [x, y] of shape) g.lineTo(x, y);
		g.fill();
		glowLine(plot, shape, plot.line, 1.5);
	}
	for (const hap of within(data.before, 1)) dot(g, ...point(hap.b, inner), 2.25, plot.text);
	for (const hap of after) node(plot, ...point(hap.b, outer), plot.line, true, 3.5);
}

function drawValues(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const found = numbers(data, cycles);
	if (!found) return void lanes(plot, data, cycles);
	const said = (v: number) => String(Number(v.toFixed(2)));
	const { height } = plot;
	const [lo, hi] = found.range;
	const x = across(plot, cycles, SCALE);
	const y = (v: number) => height - PAD - 5 - ((v - lo) / (hi - lo)) * (height - 2 * PAD - 10);
	gridLines(plot, cycles, x);
	gridAt(plot, [], [y(lo), y((lo + hi) / 2), y(hi)]);
	for (const v of [lo, (lo + hi) / 2, hi]) label(plot, said(v), NAMES + 1, y(v), { align: 'right', base: 'middle', most: NAMES - 3 });
	const steps = (list: typeof found.before) => list.map(({ b, e, v }) => [[x(b), y(v)], [x(Math.min(e, cycles)) - 1, y(v)]] as const);
	for (const step of steps(found.before)) ghostLine(plot, step);
	for (const step of steps(found.after)) {
		area(plot, step, height, plot.line, 0.3);
		glowLine(plot, step, plot.line, 2.5);
	}
}

function drawSlices(plot: Plot, data: LensData): void {
	const { cycles } = data;
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const y = (at: number) => plot.height - PAD - at * (plot.height - 2 * PAD);
	const read = (haps: readonly LensHap[]) => pieces(haps, cycles).map((p) => [[x(p.b), y(p.from)], [x(p.e), y(p.to)]] as const);
	for (const line of read(data.before)) ghostLine(plot, line);
	for (const line of read(data.after)) {
		area(plot, line, y(0), plot.line, 0.3);
		glowLine(plot, line);
		dot(plot.g, ...line[0], 2.5, plot.mark);
	}
	label(plot, 'end of the sample', 5, 3);
}

function drawKeys(canvas: HTMLCanvasElement, data: LensData): void {
	const board = (label: string, haps: readonly LensHap[]) => ({ label, lit: pitchClasses(haps) });
	const lowest = [...data.after].filter((h) => h.n !== undefined).sort((a, b) => (a.n ?? 0) - (b.n ?? 0))[0];
	const before = board('before', data.before);
	const root = lowest?.n === undefined ? {} : { root: ((Math.round(lowest.n) % 12) + 12) % 12 };
	drawKeyboards(canvas, [...(before.lit.length ? [before] : []), { ...board('after', data.after), ...root }]);
}

function drawPicks(plot: Plot, data: LensData, at?: number): void {
	const { cycles } = data;
	const now = at === undefined ? undefined : hapAt(data.before, at);
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const { g, height } = plot;
	const picks = within(data.before, cycles);
	const names = [...new Set(picks.map((p) => p.l))];
	const tab = 18;
	for (const pick of picks) {
		const share = names.length > 1 ? names.indexOf(pick.l) / (names.length - 1) : 0;
		const [left, w] = [x(pick.b), Math.max(2, x(Math.min(cycles, pick.e)) - x(pick.b) - 2)];
		// While the song plays, only the pick that sounds is lit.
		const lit = pick === now;
		g.fillStyle = now ? faded(lit ? plot.line : plot.mark, lit ? 1 : 0.16) : faded(plot.mark, 0.22 + 0.5 * share);
		roundRect(g, left, PAD, w, tab, 4);
		g.fill();
		if (w > 12) label(plot, pick.l, left + w / 2, PAD + tab / 2 + 0.5, { align: 'center', base: 'middle', bold: true, size: 10, color: lit ? plot.well : plot.key, most: w - 6 });
	}
	const after = within(data.after, cycles);
	lane(plot, after, { x, top: PAD + tab + 4, height: height - 2 * PAD - tab - 4, row: rowsOf(after) }, plot.line);
}

const FACES: Record<Exclude<Face, 'keys'>, (plot: Plot, data: LensData, at?: number) => void> = {
	cables: drawCables,
	cycles: drawCycles,
	stereo: drawStereo,
	layers: drawLayers,
	dice: drawDice,
	gate: drawDice,
	ring: drawRing,
	values: drawValues,
	slices: drawSlices,
	picks: drawPicks,
	fade: drawFade,
	lanes: (plot, data) => void lanes(plot, data, data.cycles),
};

/** Draws what a call did in the cycles of `data`, by the face of its family; `at` is how far the song is into them. */
export function drawLens(canvas: HTMLCanvasElement, face: Face, data: LensData, at?: number): void {
	if (face === 'keys') drawKeys(canvas, data);
	else FACES[face](beginPlot(canvas), data, at);
}

/** A line of words where the picture would be: why there is none. */
export function drawNote(canvas: HTMLCanvasElement, words: string): void {
	const plot = beginPlot(canvas);
	label(plot, words, plot.width / 2, plot.height / 2, { align: 'center', base: 'middle', size: 10, most: plot.width - 8 });
}
