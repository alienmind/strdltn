// An envelope curve: the corners of src/shared/envelope.ts joined, the area under it filled faintly, a dot on each
// corner a hand can drag, and the name of each stage under it. `hot` is the corner under the hand, in the marker color.
import type { Corner } from '../shared/envelope.ts';
import { area, beginPlot, faded, glowLine, gridAt, label, node } from './plot.ts';

/** The margin around the curve in pixels, so a dot at an edge is whole, and the room under it for the stages' letters. */
const PAD = 8;
const FOOT = 19;
const STAGES = ['A', 'D', 'S', 'R'];
/** The narrowest stage that gets its letter. */
const LETTER = 12;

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
	return corners.map(([x, level]) => [PAD + x * (width - 2 * PAD), PAD + (inverted ? level : 1 - level) * (height - PAD - FOOT)]);
}

/** A point in pixels back to the picture's 0 to 1 across and level. */
export function envelopeAt(x: number, y: number, width: number, height: number, inverted = false): Corner {
	const across = (x - PAD) / Math.max(1, width - 2 * PAD);
	const down = (y - PAD) / Math.max(1, height - PAD - FOOT);
	return [across, inverted ? down : 1 - down];
}

export function drawEnvelope(canvas: HTMLCanvasElement, picture: EnvelopePicture): void {
	const plot = beginPlot(canvas);
	const { width, height } = plot;
	const points = envelopePixels(picture.corners, width, height, picture.inverted);
	const floor = picture.inverted ? PAD : height - FOOT;
	gridAt(plot, [], [0.25, 0.5, 0.75].map((q) => PAD + q * (height - PAD - FOOT)));
	gridAt(plot, points.slice(1, -1).map(([x]) => x), [], faded(plot.text, 0.35));
	area(plot, points, floor);
	glowLine(plot, points);
	points.slice(1).forEach(([x], i) => {
		const from = points[i]?.[0] ?? 0;
		const letter = STAGES[i];
		if (letter && x - from >= LETTER) label(plot, letter, (from + x) / 2, height - 3, { align: 'center', base: 'bottom', bold: true });
	});
	for (const i of picture.handles ?? []) {
		const point = points[i];
		if (point) node(plot, point[0], point[1], i === picture.hot ? plot.mark : plot.line, i === picture.hot);
	}
}
