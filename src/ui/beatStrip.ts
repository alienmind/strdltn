// A beat strip: one cycle (or several, one per cell) as a row of cells, left to right, with a stronger line at each
// beat. A cell fills from the bottom as far as its value (a step's chance, a cycle where a function applies), and a
// level can run over the strip as a line (the gain of a duck). A playhead marks where the song is.
import { roundRect } from './canvas.ts';
import { area, beginPlot, faded, glowLine, label, noteBlock, type Plot, polyline } from './plot.ts';

export interface BeatStrip {
	/** One value per cell, 0 (empty) to 1 (full). */
	readonly cells: readonly number[];
	/** How many beats the strip has: every `cells.length / beats` cells a beat line. 0: none. */
	readonly beats: number;
	/** A short text in each cell (a cycle's number, a step's percentage). */
	readonly labels?: readonly string[];
	/** A level from 0 (bottom) to 1 (top), evenly across the strip, drawn as a line over the cells. */
	readonly curve?: readonly number[];
	/** Where the song is, 0 to 1 across. */
	readonly at?: number;
}

const PAD = 5;

export function drawBeatStrip(canvas: HTMLCanvasElement, strip: BeatStrip): void {
	const plot = beginPlot(canvas);
	const { g, width, height, line, grid, mark, text } = plot;
	const n = Math.max(1, strip.cells.length);
	const cell = (width - 2 * PAD) / n;
	const inner = height - 2 * PAD;
	strip.cells.forEach((value, i) => {
		const x = PAD + i * cell + 1;
		const w = Math.max(1, cell - 2);
		g.fillStyle = faded(grid, 0.6);
		roundRect(g, x, PAD, w, inner, 3);
		g.fill();
		const full = Math.min(1, Math.max(0, value)) * inner;
		if (full <= 0) return;
		if (strip.curve) {
			g.fillStyle = faded(line, 0.22);
			roundRect(g, x, PAD + inner - full, w, full, 3);
			g.fill();
		} else noteBlock(plot, { x, y: PAD + inner - full, w, h: full }, line);
	});
	if (strip.beats > 0 && n > strip.beats) {
		g.strokeStyle = faded(text, 0.6);
		g.lineWidth = 1;
		for (let b = 1; b < strip.beats; b++) {
			const x = PAD + (b * (width - 2 * PAD)) / strip.beats;
			polyline(g, [[x, 0], [x, height]]);
		}
	}
	if (strip.labels) labels(plot, strip.labels, strip.cells, cell);
	if (strip.curve && strip.curve.length > 1) {
		const m = strip.curve.length - 1;
		const points = strip.curve.map((v, i) => [PAD + (i / m) * (width - 2 * PAD), PAD + (1 - Math.min(1, Math.max(0, v))) * inner] as const);
		area(plot, points, height - PAD);
		glowLine(plot, points);
	}
	if (strip.at !== undefined) {
		g.strokeStyle = mark;
		g.lineWidth = 1.5;
		const x = PAD + strip.at * (width - 2 * PAD);
		polyline(g, [[x, 0], [x, height]]);
	}
}

/** The label of each cell at its foot, bright on a filled one. */
function labels(plot: Plot, texts: readonly string[], values: readonly number[], cell: number): void {
	texts.forEach((text, i) => {
		if (text) label(plot, text, PAD + (i + 0.5) * cell, plot.height - PAD - 3, { align: 'center', base: 'bottom', bold: true, color: (values[i] ?? 0) > 0.15 ? plot.key : plot.text, most: Math.max(4, cell - 3) });
	});
}
