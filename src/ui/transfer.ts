// A transfer curve: what a device does to a level, input across and output up, both on the same scale. The straight
// line of no change is dashed under it. A waveshaper draws it from -1 to 1 with the axes through 0 (the Distort and
// Shape cards); a compressor from -60 to 0 dB with its threshold marked.
import { beginPlot, polyline } from './plot.ts';

export interface TransferCurve {
	/** The output for each input, evenly from `range[0]` to `range[1]`. */
	readonly points: readonly number[];
	/** The scale of both axes: [-1, 1] for a sample, [-60, 0] for decibels. */
	readonly range: readonly [number, number];
	/** Values on both axes that get a grid line (the axes through 0 of a waveshaper). */
	readonly grid?: readonly number[];
	/** Inputs marked with a line across the whole height in the marker color (a threshold). */
	readonly marks?: readonly number[];
	/** An output band drawn faintly behind the curve: how loud the part comes out now. */
	readonly band?: readonly [number, number];
}

/** Draws `curve` on `canvas`, sized to its box, in the colors of plot.css. */
export function drawTransfer(canvas: HTMLCanvasElement, curve: TransferCurve): void {
	const { g, width, height, line, grid, mark } = beginPlot(canvas);
	const [lo, hi] = curve.range;
	const span = hi - lo || 1;
	const x = (v: number) => ((v - lo) / span) * width;
	const y = (v: number) => (1 - (Math.min(hi, Math.max(lo, v)) - lo) / span) * height;
	if (curve.band) {
		g.globalAlpha = 0.18;
		g.fillStyle = line;
		g.fillRect(0, y(curve.band[1]), width, y(curve.band[0]) - y(curve.band[1]));
		g.globalAlpha = 1;
	}
	g.strokeStyle = grid;
	g.lineWidth = 1;
	for (const v of curve.grid ?? []) {
		polyline(g, [[x(v), 0], [x(v), height]]);
		polyline(g, [[0, y(v)], [width, y(v)]]);
	}
	g.setLineDash([3, 3]);
	polyline(g, [[x(lo), y(lo)], [x(hi), y(hi)]]);
	g.strokeStyle = mark;
	for (const v of curve.marks ?? []) polyline(g, [[x(v), 0], [x(v), height]]);
	g.setLineDash([]);
	const n = curve.points.length;
	if (n < 2) return;
	g.strokeStyle = line;
	g.lineWidth = 2;
	polyline(g, curve.points.map((v, i) => [(i / (n - 1)) * width, y(v)] as const));
}
