// Small keyboards side by side, one octave each from C, with a label above: the keys of a pitch class lit in the line
// color, the root's key in the marker color. The Chord card draws one per bar, the Scale card one.
import type { Keys } from '../shared/rack/harmony.ts';
import { roundRect } from './canvas.ts';
import { beginPlot } from './plot.ts';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** The black keys by the white key they stand right of. */
const BLACK: Readonly<Record<number, number>> = { 0: 1, 1: 3, 3: 6, 4: 8, 5: 10 };
const LABEL = 12;
const GAP = 4;

function keyColor(pc: number, keys: Keys, lit: string, root: string, off: string): string {
	if (keys.root === pc) return root;
	return keys.lit.includes(pc) ? lit : off;
}

function octave(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, keys: Keys, colors: { line: string; mark: string; grid: string; text: string }): void {
	const white = w / WHITE.length;
	WHITE.forEach((pc, i) => {
		g.fillStyle = keyColor(pc, keys, colors.line, colors.mark, colors.text);
		g.globalAlpha = keys.lit.includes(pc) ? 1 : 0.35;
		roundRect(g, x + i * white + 0.5, y, white - 1, h, 1.5);
		g.fill();
	});
	g.globalAlpha = 1;
	for (const [after, pc] of Object.entries(BLACK)) {
		const left = x + (Number(after) + 1) * white - white * 0.3;
		g.fillStyle = keys.lit.includes(pc) ? keyColor(pc, keys, colors.line, colors.mark, colors.text) : colors.grid;
		roundRect(g, left, y, white * 0.6, h * 0.6, 1.5);
		g.fill();
	}
}

/** Draws `boards` across the canvas, as many as fit at 28 pixels or more each. */
export function drawKeyboards(canvas: HTMLCanvasElement, boards: readonly Keys[]): void {
	const { g, width, height, line, grid, mark, text } = beginPlot(canvas);
	const count = Math.max(1, Math.min(boards.length, Math.floor((width - GAP) / (28 + GAP))));
	const w = (width - GAP * (count + 1)) / count;
	g.font = '10px sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'top';
	boards.slice(0, count).forEach((keys, i) => {
		const x = GAP + i * (w + GAP);
		g.fillStyle = text;
		g.fillText(keys.label, x + w / 2, 2, w);
		octave(g, x, LABEL + 2, w, height - LABEL - 6, keys, { line, mark, grid, text });
	});
}
