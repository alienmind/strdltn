// The piano roll's ruler and playhead: canvas routines that need only where a time falls on the canvas.
import type { ClipColors } from './state.ts';

export const RULER = 20;

export interface RulerView {
	/** The x of a time in cycles from the first shown cycle. */
	xOf(t: number): number;
	cycles: number;
	/** The song's cycle of the first shown one, for the bar numbers. */
	from: number;
	width: number;
	colors: ClipColors;
	font: string;
}

/** Bar numbers from 1, a tick per bar and a short one per beat. */
export function drawRuler(g: CanvasRenderingContext2D, view: RulerView): void {
	const { colors, xOf } = view;
	g.fillStyle = colors.shade;
	g.fillRect(0, 0, view.width, RULER);
	g.fillStyle = colors.fg;
	g.font = `10px ${view.font}`;
	for (let b = 0; b < view.cycles; b++) {
		const x = Math.round(xOf(b));
		g.fillRect(x, 4, 1, RULER - 4);
		g.fillText(String(view.from + b + 1), x + 4, 13);
		for (let beat = 1; beat < 4; beat++) g.fillRect(Math.round(xOf(b + beat / 4)), RULER - 5, 1, 5);
	}
}

/** A line down the whole canvas at `x`, with a small triangle on top. */
export function drawPlayhead(g: CanvasRenderingContext2D, x: number, height: number, color: string): void {
	const at = Math.round(x) + 0.5;
	g.strokeStyle = color;
	g.lineWidth = 1;
	g.beginPath();
	g.moveTo(at, 0);
	g.lineTo(at, height);
	g.stroke();
	g.fillStyle = color;
	g.beginPath();
	g.moveTo(at - 4, 0);
	g.lineTo(at + 4, 0);
	g.lineTo(at, 7);
	g.fill();
}
