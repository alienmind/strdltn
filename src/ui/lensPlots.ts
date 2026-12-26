// The pictures of what a pattern function did, one per face (src/shared/rack/faces.ts), from the notes the engine
// played before and after the call. The notes before stand faint or in outline, the notes after in the track color.
import {
	cables, changedCycles, cyclesToShow, fates, type LensData, type LensHap, numbers, pieces, pitchClasses, rowsOf, within,
} from '../shared/rack/lens.ts';
import type { Face } from '../shared/rack/faces.ts';
import { roundRect } from './canvas.ts';
import { drawKeyboards } from './keyboard.ts';
import { beginPlot, dot, type Plot, polyline } from './plot.ts';

const PAD = 4;

/** Where a time stands across the plot, for a window of `cycles`. */
const across = (plot: Plot, cycles: number) => (t: number) => PAD + (t / cycles) * (plot.width - 2 * PAD);

/** A line at each cycle, and at each beat while they are not too close. */
function gridLines(plot: Plot, cycles: number, x: (t: number) => number): void {
	const { g, height, grid, text } = plot;
	const beats = cycles <= 2 ? 4 : 1;
	g.lineWidth = 1;
	for (let i = 1; i < cycles * beats; i++) {
		g.strokeStyle = i % beats ? grid : text;
		polyline(g, [[x(i / beats), 0], [x(i / beats), height]]);
	}
}

interface LaneBox {
	x: (t: number) => number;
	top: number;
	height: number;
	row: ReturnType<typeof rowsOf>;
}

/** The notes of a lane as blocks on rows, their height their loudness, `hollow` in outline only. */
function lane(plot: Plot, haps: readonly LensHap[], box: LaneBox, look: { color: string; alpha: number; hollow?: boolean }): void {
	const { g } = plot;
	g.fillStyle = g.strokeStyle = look.color;
	g.lineWidth = 1;
	for (const hap of haps) {
		const { row, rows } = box.row(hap);
		const h = box.height / rows;
		const loud = Math.min(1, Math.max(0.25, hap.g ?? 1));
		const left = box.x(hap.b);
		const w = Math.max(2, box.x(hap.e) - left - 1.5);
		g.globalAlpha = look.alpha * (look.hollow ? 1 : 0.35 + 0.65 * loud);
		roundRect(g, left, box.top + box.height - (row + 1) * h + 0.5, w, Math.max(2, h - 1), Math.min(2, h / 3));
		if (look.hollow) g.stroke();
		else g.fill();
	}
	g.globalAlpha = 1;
}

/** Two lanes, the notes before over the notes after; `between` pixels are left for the cables. */
function lanes(plot: Plot, data: LensData, cycles: number, between = 6): LaneBox {
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const height = (plot.height - 2 * PAD - between) / 2;
	const [before, after] = [within(data.before, cycles), within(data.after, cycles)];
	const row = rowsOf(before, after);
	lane(plot, before, { x, top: PAD, height, row }, { color: plot.text, alpha: 0.6 });
	const bottom = { x, top: PAD + height + between, height, row };
	lane(plot, after, bottom, { color: plot.line, alpha: 1 });
	return bottom;
}

function drawCables(plot: Plot, data: LensData): void {
	const cycles = cyclesToShow(data, 2);
	const between = Math.min(34, plot.height * 0.4);
	const bottom = lanes(plot, data, cycles, between);
	const { g } = plot;
	g.lineWidth = 1.5;
	for (const cable of cables(data, cycles)) {
		if (cable.from === undefined) continue;
		const [from, to] = [bottom.x(cable.from) + 2, bottom.x(cable.to) + 2];
		const [top, end] = [bottom.top - between, bottom.top];
		const moved = Math.abs(cable.from - cable.to) > 1e-4;
		g.strokeStyle = moved ? plot.mark : plot.grid;
		g.globalAlpha = moved ? 0.9 : 1;
		g.beginPath();
		g.moveTo(from, top);
		g.bezierCurveTo(from, top + between * 0.6, to, end - between * 0.6, to, end);
		g.stroke();
	}
	g.globalAlpha = 1;
}

function drawCycles(plot: Plot, data: LensData): void {
	const { g, width, height } = plot;
	const changed = changedCycles(data);
	const columns = Math.ceil(changed.length / 2);
	const w = (width - 2 * PAD) / columns;
	const h = (height - 2 * PAD) / 2;
	const row = rowsOf(data.after);
	g.font = '9px sans-serif';
	g.textBaseline = 'top';
	changed.forEach((on, c) => {
		const left = PAD + (c % columns) * w;
		const top = PAD + Math.floor(c / columns) * h;
		g.fillStyle = on ? plot.line : plot.grid;
		g.globalAlpha = on ? 0.28 : 0.5;
		roundRect(g, left + 1, top + 1, w - 2, h - 2, 3);
		g.fill();
		g.globalAlpha = 1;
		const notes = data.after.filter((n) => n.b >= c - 1e-4 && n.b < c + 1 - 1e-4).map((n) => ({ ...n, e: Math.min(n.e, c + 1) }));
		lane(plot, notes, { x: (t) => left + 3 + (t - c) * (w - 6), top: top + 11, height: h - 15, row }, { color: on ? plot.line : plot.text, alpha: on ? 1 : 0.7 });
		g.fillStyle = plot.text;
		g.fillText(String(c + 1), left + 4, top + 3);
	});
}

function drawStereo(plot: Plot, data: LensData): void {
	const cycles = cyclesToShow(data, 1);
	const x = across(plot, cycles);
	const { g, width, height } = plot;
	gridLines(plot, cycles, x);
	const mid = height / 2;
	g.strokeStyle = plot.text;
	polyline(g, [[0, mid], [width, mid]]);
	const haps = within(data.after, cycles);
	const row = rowsOf(haps);
	const half = mid - PAD - 3;
	// Left over the line, right under it, a note in the middle on both.
	lane(plot, haps.filter((h) => (h.pan ?? 0.5) <= 0.5), { x, top: PAD, height: half, row }, { color: plot.line, alpha: 1 });
	lane(plot, haps.filter((h) => (h.pan ?? 0.5) >= 0.5), { x, top: mid + 3, height: half, row }, { color: plot.mark, alpha: 1 });
	g.fillStyle = plot.text;
	g.font = '9px sans-serif';
	g.textAlign = 'right';
	g.textBaseline = 'top';
	g.fillText('L', width - 4, 3);
	g.textBaseline = 'bottom';
	g.fillText('R', width - 4, height - 3);
}

function drawLayers(plot: Plot, data: LensData): void {
	const cycles = cyclesToShow(data, 1);
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const found = fates(data, cycles);
	const row = rowsOf(found.map((f) => f.hap));
	const { g, height } = plot;
	for (const { hap, fate } of found) {
		const at = row(hap);
		const h = (height - 2 * PAD) / at.rows;
		const floor = height - PAD - at.row * h;
		const tall = Math.max(2, (h - 1) * Math.min(1, Math.max(0.08, hap.g ?? 0.9)));
		g.globalAlpha = fate === 'gone' ? 0.6 : 1;
		g.fillStyle = plot.line;
		g.strokeStyle = plot.text;
		roundRect(g, x(hap.b), floor - tall, Math.max(2, x(hap.e) - x(hap.b) - 1.5), tall, 1.5);
		if (fate === 'added' || fate === 'changed') g.fill();
		else g.stroke();
	}
	g.globalAlpha = 1;
}

function drawDice(plot: Plot, data: LensData): void {
	const cycles = Math.min(4, data.cycles);
	const { g, width, height } = plot;
	const found = fates(data, cycles);
	const row = rowsOf(found.map((f) => f.hap));
	// A line per cycle: the same place in the bar stands in one column, so the dice show down it.
	const h = (height - 2 * PAD) / cycles;
	for (let c = 0; c < cycles; c++) {
		const x = (t: number) => PAD + (t - c) * (width - 2 * PAD);
		const box = { x, top: PAD + c * h + 1, height: h - 3, row };
		const of = (fate: string) => found.filter((f) => f.fate === fate && f.hap.b >= c - 1e-4 && f.hap.b < c + 1 - 1e-4).map((f) => ({ ...f.hap, e: Math.min(f.hap.e, c + 1) }));
		lane(plot, of('kept'), box, { color: plot.line, alpha: 1 });
		lane(plot, [...of('changed'), ...of('added')], box, { color: plot.mark, alpha: 1 });
		lane(plot, of('gone'), box, { color: plot.text, alpha: 0.7, hollow: true });
		if (!c) continue;
		g.strokeStyle = plot.grid;
		polyline(g, [[0, PAD + c * h - 1], [width, PAD + c * h - 1]]);
	}
}

function drawRing(plot: Plot, data: LensData): void {
	const { g, width, height } = plot;
	const [cx, cy] = [width / 2, height / 2];
	const outer = Math.min(cx, cy) - 5;
	const inner = outer * 0.6;
	const angle = (t: number) => t * 2 * Math.PI - Math.PI / 2;
	g.lineWidth = 1;
	g.strokeStyle = plot.grid;
	for (const r of [inner, outer]) {
		g.beginPath();
		g.arc(cx, cy, r, 0, 2 * Math.PI);
		g.stroke();
	}
	const point = (t: number, r: number) => [cx + Math.cos(angle(t)) * r, cy + Math.sin(angle(t)) * r] as const;
	const after = within(data.after, 1);
	// The notes joined in their order: the shape of the rhythm.
	if (after.length > 1) {
		g.fillStyle = g.strokeStyle = plot.line;
		g.globalAlpha = 0.3;
		g.beginPath();
		after.forEach((hap, i) => g[i ? 'lineTo' : 'moveTo'](...point(hap.b, outer)));
		g.closePath();
		g.fill();
		g.globalAlpha = 1;
	}
	for (const hap of within(data.before, 1)) dot(g, ...point(hap.b, inner), 2, plot.text);
	for (const hap of after) dot(g, ...point(hap.b, outer), 3.5, plot.line, plot.grid);
}

function drawValues(plot: Plot, data: LensData): void {
	const cycles = cyclesToShow(data, 2);
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const found = numbers(data, cycles);
	if (!found) return void lanes(plot, data, cycles);
	const { g, height } = plot;
	const [lo, hi] = found.range;
	const y = (v: number) => height - PAD - 2 - ((v - lo) / (hi - lo)) * (height - 2 * PAD - 14);
	const steps = (list: typeof found.before) => list.forEach(({ b, e, v }) => polyline(g, [[x(b), y(v)], [x(Math.min(e, cycles)), y(v)]]));
	g.setLineDash([3, 3]);
	g.strokeStyle = plot.text;
	g.lineWidth = 1.5;
	steps(found.before);
	g.setLineDash([]);
	g.strokeStyle = plot.line;
	g.lineWidth = 2.5;
	steps(found.after);
	const said = (v: number) => String(Number(v.toFixed(2)));
	g.fillStyle = plot.text;
	g.font = '9px sans-serif';
	g.textBaseline = 'top';
	g.fillText(`${said(lo)} .. ${said(hi)}`, PAD, 2);
}

function drawSlices(plot: Plot, data: LensData): void {
	const cycles = Math.min(2, data.cycles);
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const { g, height } = plot;
	const y = (at: number) => height - PAD - at * (height - 2 * PAD);
	const read = (color: string, width: number, haps: readonly LensHap[]) => {
		g.strokeStyle = color;
		g.lineWidth = width;
		for (const p of pieces(haps, cycles)) polyline(g, [[x(p.b), y(p.from)], [x(p.e), y(p.to)]]);
	};
	g.setLineDash([3, 3]);
	read(plot.text, 1, data.before);
	g.setLineDash([]);
	read(plot.line, 2.5, data.after);
	for (const p of pieces(data.after, cycles)) dot(g, x(p.b), y(p.from), 2, plot.mark);
}

function drawKeys(canvas: HTMLCanvasElement, data: LensData): void {
	const board = (label: string, haps: readonly LensHap[]) => ({ label, lit: pitchClasses(haps) });
	const lowest = [...data.after].filter((h) => h.n !== undefined).sort((a, b) => (a.n ?? 0) - (b.n ?? 0))[0];
	const before = board('before', data.before);
	const root = lowest?.n === undefined ? {} : { root: ((Math.round(lowest.n) % 12) + 12) % 12 };
	drawKeyboards(canvas, [...(before.lit.length ? [before] : []), { ...board('after', data.after), ...root }]);
}

function drawPicks(plot: Plot, data: LensData): void {
	const cycles = cyclesToShow(data, 4) === 1 ? Math.min(2, data.cycles) : cyclesToShow(data, 4);
	const x = across(plot, cycles);
	gridLines(plot, cycles, x);
	const { g, height } = plot;
	const picks = within(data.before, cycles);
	const names = [...new Set(picks.map((p) => p.l))];
	const top = 16;
	g.font = '10px sans-serif';
	g.textBaseline = 'middle';
	for (const pick of picks) {
		const share = names.length > 1 ? names.indexOf(pick.l) / (names.length - 1) : 0;
		const [left, w] = [x(pick.b), Math.max(2, x(Math.min(cycles, pick.e)) - x(pick.b) - 1.5)];
		g.fillStyle = plot.mark;
		g.globalAlpha = 0.25 + 0.55 * share;
		roundRect(g, left, PAD, w, top - 2, 2);
		g.fill();
		g.globalAlpha = 1;
		g.fillStyle = plot.text;
		if (w > 12) g.fillText(pick.l, left + 4, PAD + top / 2, w - 6);
	}
	const after = within(data.after, cycles);
	lane(plot, after, { x, top: PAD + top + 2, height: height - 2 * PAD - top - 2, row: rowsOf(after) }, { color: plot.line, alpha: 1 });
}

const FACES: Record<Exclude<Face, 'keys'>, (plot: Plot, data: LensData) => void> = {
	cables: drawCables,
	cycles: drawCycles,
	stereo: drawStereo,
	layers: drawLayers,
	dice: drawDice,
	ring: drawRing,
	values: drawValues,
	slices: drawSlices,
	picks: drawPicks,
	lanes: (plot, data) => void lanes(plot, data, cyclesToShow(data, 2)),
};

/** Draws what a call did, by the face of its family. */
export function drawLens(canvas: HTMLCanvasElement, face: Face, data: LensData): void {
	if (face === 'keys') drawKeys(canvas, data);
	else FACES[face](beginPlot(canvas), data);
}

/** A line of words where the picture would be: why there is none. */
export function drawNote(canvas: HTMLCanvasElement, words: string): void {
	const { g, width, height, text } = beginPlot(canvas);
	g.fillStyle = text;
	g.font = '10px sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.fillText(words, width / 2, height / 2, width - 8);
}
