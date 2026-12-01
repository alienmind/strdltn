// An envelope curve: the corners of src/shared/envelope.ts joined, the area under it filled faintly, a dot on each
// corner a hand can drag. `hot` is the corner under the hand, drawn in the marker color.
import type { Corner } from '../shared/envelope.ts';
import { beginPlot, dot, fillUnder, polyline } from './plot.ts';

/** The margin around the curve in pixels, so a dot at an edge is whole. */
const PAD = 5;

export interface EnvelopePicture {
	readonly corners: readonly Corner[];
	/** The corners that get a dot: the draggable ones. */
	readonly handles?: readonly number[];
	/** The corner under the hand, or -1. */
	readonly hot?: number;
	/** Upside down: a negative filter envelope closes the filter instead of opening it. */
	readonly inverted?: boolean;
}

/** The corners in pixels of a canvas `width` by `height`. */
export function envelopePixels(corners: readonly Corner[], width: number, height: number, inverted = false): [number, number][] {
	return corners.map(([x, level]) => [PAD + x * (width - 2 * PAD), PAD + (inverted ? level : 1 - level) * (height - 2 * PAD)]);
}

/** A point in pixels back to the picture's 0 to 1 across and level. */
export function envelopeAt(x: number, y: number, width: number, height: number, inverted = false): Corner {
	const across = (x - PAD) / Math.max(1, width - 2 * PAD);
	const down = (y - PAD) / Math.max(1, height - 2 * PAD);
	return [across, inverted ? down : 1 - down];
}

export function drawEnvelope(canvas: HTMLCanvasElement, picture: EnvelopePicture): void {
	const { g, width, height, line, grid, mark } = beginPlot(canvas);
	const points = envelopePixels(picture.corners, width, height, picture.inverted);
	const floor = picture.inverted ? PAD : height - PAD;
	g.strokeStyle = grid;
	g.lineWidth = 1;
	polyline(g, [[0, floor], [width, floor]]);
	for (const [x] of points.slice(1, -1)) polyline(g, [[x, PAD], [x, height - PAD]]);
	g.globalAlpha = 0.2;
	g.fillStyle = line;
	fillUnder(g, points, floor);
	g.globalAlpha = 1;
	g.strokeStyle = line;
	g.lineWidth = 2;
	polyline(g, points);
	for (const i of picture.handles ?? []) {
		const point = points[i];
		if (point) dot(g, point[0], point[1], i === picture.hot ? 4 : 3, i === picture.hot ? mark : line, grid);
	}
}
