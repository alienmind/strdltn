// A stereo field: left to right across, and a second axis up (a pitch) when the picture has one. Dots stand in it: the
// part's place in the stereo (pan) or the voices of a unison fanned in pitch and stereo (detune). Colors from plot.ts.
import { beginPlot, faded, gridAt, label, node } from './plot.ts';

export interface FieldPicture {
	/** Each dot: `x` from left (-1) to right (1), `y` from -1 (bottom) to 1 (top). */
	readonly dots: readonly { x: number; y: number }[];
}

/** The margin around the field in pixels, so a dot at an edge is whole. */
const PAD = 6;

export function drawField(canvas: HTMLCanvasElement, picture: FieldPicture): void {
	const plot = beginPlot(canvas);
	const { g, width, height } = plot;
	// One radius for both axes, so the rings are round in a box of any shape.
	const radius = Math.min(width, height) / 2 - PAD;
	const px = (x: number) => width / 2 + x * radius;
	const py = (y: number) => height / 2 - y * radius;
	gridAt(plot, [px(0)], [py(0)], faded(plot.text, 0.4));
	// Rings around the listener.
	g.strokeStyle = plot.grid;
	for (const share of [0.5, 1]) {
		g.beginPath();
		g.arc(px(0), py(0), radius * share, 0, 2 * Math.PI);
		g.stroke();
	}
	label(plot, 'L', 4, 3, { bold: true });
	label(plot, 'R', width - 4, 3, { align: 'right', bold: true });
	for (const { x, y } of picture.dots) node(plot, px(Math.max(-1, Math.min(1, x))), py(Math.max(-1, Math.min(1, y))));
}
