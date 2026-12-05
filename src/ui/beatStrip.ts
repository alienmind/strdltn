// A beat strip: one cycle (or several, one per cell) as a row of cells, left to right, with a stronger line at each
// beat. A cell fills from the bottom as far as its value (a step's chance, a cycle where a function applies), and a
// level can run over the strip as a line (the gain of a duck). A playhead marks where the song is.
import { roundRect } from './canvas.ts';
import { beginPlot, polyline } from './plot.ts';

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

const PAD = 2;

export function drawBeatStrip(canvas: HTMLCanvasElement, strip: BeatStrip): void {
	const { g, width, height, line, grid, mark, text } = beginPlot(canvas);
	const n = Math.max(1, strip.cells.length);
	const cell = (width - 2 * PAD) / n;
	const inner = height - 2 * PAD;
	strip.cells.forEach((value, i) => {
		const x = PAD + i * cell + 1;
		const w = Math.max(1, cell - 2);
		g.fillStyle = grid;
		roundRect(g, x, PAD, w, inner, 2);
		g.fill();
		const full = Math.min(1, Math.max(0, value)) * inner;
		if (full <= 0) return;
		g.fillStyle = line;
		g.globalAlpha = strip.curve ? 0.35 : 0.85;
		roundRect(g, x, PAD + inner - full, w, full, 2);
		g.fill();
		g.globalAlpha = 1;
	});
	if (strip.beats > 0 && n > strip.beats) {
		g.strokeStyle = text;
		g.lineWidth = 1;
		for (let b = 1; b < strip.beats; b++) {
			const x = PAD + (b * (width - 2 * PAD)) / strip.beats;
			polyline(g, [[x, 0], [x, height]]);
		}
	}
	if (strip.labels) labels(g, strip.labels, cell, height, text);
	if (strip.curve && strip.curve.length > 1) {
		const m = strip.curve.length - 1;
		g.strokeStyle = line;
		g.lineWidth = 2;
		polyline(g, strip.curve.map((v, i) => [PAD + (i / m) * (width - 2 * PAD), PAD + (1 - Math.min(1, Math.max(0, v))) * inner] as const));
	}
	if (strip.at !== undefined) {
		g.strokeStyle = mark;
		g.lineWidth = 1.5;
		const x = PAD + strip.at * (width - 2 * PAD);
		polyline(g, [[x, 0], [x, height]]);
	}
}

function labels(g: CanvasRenderingContext2D, texts: readonly string[], cell: number, height: number, color: string): void {
	g.fillStyle = color;
	g.font = '9px sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'top';
	texts.forEach((label, i) => {
		if (label) g.fillText(label, PAD + (i + 0.5) * cell, PAD + 2, Math.max(4, cell - 2));
	});
}
