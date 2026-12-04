// A stereo field: left to right across, and a second axis up (a pitch) when the picture has one. Dots stand in it: the
// part's place in the stereo (pan) or the voices of a unison fanned in pitch and stereo (detune). Colors from plot.ts.
import { beginPlot, dot, polyline } from './plot.ts';

export interface FieldPicture {
	/** Each dot: `x` from left (-1) to right (1), `y` from -1 (bottom) to 1 (top). */
	readonly dots: readonly { x: number; y: number }[];
}

/** The margin around the field in pixels, so a dot at an edge is whole. */
const PAD = 6;

export function drawField(canvas: HTMLCanvasElement, picture: FieldPicture): void {
	const { g, width, height, line, grid, text } = beginPlot(canvas);
	const px = (x: number) => PAD + ((x + 1) / 2) * (width - 2 * PAD);
	const py = (y: number) => PAD + ((1 - y) / 2) * (height - 2 * PAD);
	g.strokeStyle = grid;
	g.lineWidth = 1;
	polyline(g, [[PAD, py(0)], [width - PAD, py(0)]]);
	polyline(g, [[px(0), PAD], [px(0), height - PAD]]);
	g.fillStyle = text;
	g.font = '9px sans-serif';
	g.textBaseline = 'top';
	g.fillText('L', 1, 1);
	g.textAlign = 'right';
	g.fillText('R', width - 1, 1);
	for (const { x, y } of picture.dots) dot(g, px(Math.max(-1, Math.min(1, x))), py(Math.max(-1, Math.min(1, y))), 3, line, grid);
}
