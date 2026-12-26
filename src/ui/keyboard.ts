// Small keyboards, one octave each from C, with a label above: the keys of a pitch class lit in the line
// color, the root's key in the marker color. The Chord card draws one per bar, the Scale card one.
import type { Keys } from '../shared/rack/harmony.ts';
import { roundRect } from './canvas.ts';
import { beginPlot, faded, label, type Plot } from './plot.ts';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** The black keys by the white key they stand right of. */
const BLACK: Readonly<Record<number, number>> = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 };
const LABEL = 14;
const GAP = 6;
/** The narrowest white key, and the lowest row of keyboards. */
const KEY = 15;
const ROW = 52;

interface Box {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
}

/**
 * The light on a key, over its color: brighter down one side of the face, a soft shade under the lid and down the other
 * side, and a front edge that turns away from the light. `raised` is a black key, whose front slopes and is longer.
 */
function gloss(plot: Plot, box: Box, raised: boolean): void {
	const { g } = plot;
	const front = raised ? Math.max(4, box.h * 0.14) : 3;
	const face = box.h - front;
	const fill = (style: string | CanvasGradient, x: number, y: number, w: number, h: number, r = 0) => {
		g.fillStyle = style;
		roundRect(g, x, y, w, h, r);
		g.fill();
	};
	const down = g.createLinearGradient(0, box.y, 0, box.y + face);
	down.addColorStop(0, faded(plot.blackKey, raised ? 0 : 0.45));
	down.addColorStop(0.16, faded(plot.blackKey, 0));
	down.addColorStop(0.45, faded(plot.key, 0));
	down.addColorStop(1, faded(plot.key, raised ? 0.16 : 0.42));
	fill(down, box.x, box.y, box.w, face, 2);
	// The streak of light on the face.
	const side = raised ? 0.2 : 0.1;
	const streak = g.createLinearGradient(box.x, 0, box.x + box.w, 0);
	streak.addColorStop(0, faded(plot.key, 0));
	streak.addColorStop(side, faded(plot.key, raised ? 0.34 : 0.4));
	streak.addColorStop(side + 0.3, faded(plot.key, 0));
	streak.addColorStop(0.8, faded(plot.blackKey, 0));
	streak.addColorStop(1, faded(plot.blackKey, 0.32));
	fill(streak, box.x, box.y, box.w, face, 2);
	// The edge where the face ends, and the front below it.
	fill(faded(plot.key, raised ? 0.45 : 0.8), box.x + 1, box.y + face - 1, box.w - 2, 1);
	fill(faded(plot.blackKey, raised ? 0.6 : 0.4), box.x, box.y + face, box.w, front, 2);
}

function paint(plot: Plot, keys: Keys, pc: number, box: Box, raised = false): void {
	const { g } = plot;
	const plain = raised ? plot.blackKey : faded(plot.key, 0.62);
	g.fillStyle = !keys.lit.includes(pc) ? plain : keys.root === pc ? plot.mark : plot.line;
	roundRect(g, box.x, box.y, box.w, box.h, 2);
	g.fill();
	gloss(plot, box, raised);
}

function octave(plot: Plot, x: number, y: number, w: number, h: number, keys: Keys): void {
	const white = w / WHITE.length;
	WHITE.forEach((pc, i) => paint(plot, keys, pc, { x: x + i * white + 0.5, y, w: white - 1, h }));
	for (const [after, pc] of Object.entries(BLACK)) {
		const box = { x: x + (Number(after) + 1) * white - white * 0.32, y, w: white * 0.64, h: h * 0.6 };
		// The shadow of a black key on the white ones, then the gap around it.
		plot.g.fillStyle = faded(plot.blackKey, 0.35);
		roundRect(plot.g, box.x, y, box.w + 3, box.h + 4, 2);
		plot.g.fill();
		plot.g.fillStyle = plot.well;
		roundRect(plot.g, box.x - 1, y, box.w + 2, box.h + 1, 2);
		plot.g.fill();
		paint(plot, keys, pc, box, true);
	}
}

/**
 * Columns and rows for `count` keyboards in a display: one under the other while there is room, so the keys stay wide,
 * then in columns. Fewer than `count` places when they do not all fit.
 */
function places(count: number, width: number, height: number): { columns: number; rows: number } {
	const most = Math.max(1, Math.floor(width / (WHITE.length * KEY + GAP)));
	const down = Math.max(1, Math.floor(height / ROW));
	const columns = Math.min(most, Math.max(1, Math.ceil(count / down)));
	return { columns, rows: Math.min(down, Math.ceil(count / columns)) };
}

/** Draws as many of `boards` as fit with keys wide enough to read. */
export function drawKeyboards(canvas: HTMLCanvasElement, boards: readonly Keys[]): void {
	const plot = beginPlot(canvas);
	const { columns, rows } = places(boards.length, plot.width - GAP, plot.height - GAP);
	const w = (plot.width - GAP * (columns + 1)) / columns;
	const row = (plot.height - GAP) / rows;
	// A key at most three and a half times as long as it is wide: longer looks like a fence.
	const h = Math.min(row - LABEL - GAP, (w / WHITE.length) * 3.5);
	const lead = (row - LABEL - h - GAP) / 2;
	boards.slice(0, columns * rows).forEach((keys, i) => {
		const x = GAP + (i % columns) * (w + GAP);
		const top = GAP + Math.floor(i / columns) * row + lead;
		label(plot, keys.label, x, top, { most: w, size: 10, bold: true, color: plot.ink });
		octave(plot, x, top + LABEL, w, h, keys);
	});
}
