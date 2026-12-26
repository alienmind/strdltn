// A transfer curve: what a device does to a level, input across and output up, both on the same scale. The straight
// line of no change is dashed under it. A waveshaper draws it from -1 to 1 with the axes through 0 (the Distort and
// Shape cards); a compressor from -60 to 0 dB with its threshold marked.
import { area, beginPlot, faded, ghostLine, glowLine, gridAt, label } from './plot.ts';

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

const QUARTERS = [0.25, 0.5, 0.75];

/** Draws `curve` on `canvas`, sized to its box, in the colors of plot.css. */
export function drawTransfer(canvas: HTMLCanvasElement, curve: TransferCurve): void {
	const plot = beginPlot(canvas);
	const { g, width, height } = plot;
	const [lo, hi] = curve.range;
	const span = hi - lo || 1;
	const x = (v: number) => ((v - lo) / span) * width;
	const y = (v: number) => 3 + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / span) * (height - 6);
	if (curve.band) {
		g.fillStyle = faded(plot.mark, 0.2);
		g.fillRect(0, y(curve.band[1]), width, y(curve.band[0]) - y(curve.band[1]));
	}
	gridAt(plot, QUARTERS.map((q) => q * width), QUARTERS.map((q) => q * height));
	gridAt(plot, (curve.grid ?? []).map(x), (curve.grid ?? []).map(y), faded(plot.text, 0.5));
	ghostLine(plot, [[x(lo), y(lo)], [x(hi), y(hi)]]);
	for (const v of curve.marks ?? []) {
		ghostLine(plot, [[x(v), 0], [x(v), height]], plot.mark);
		label(plot, String(Math.round(v)), x(v) > width / 2 ? x(v) - 4 : x(v) + 4, height - 4, { align: x(v) > width / 2 ? 'right' : 'left', base: 'bottom', color: plot.mark });
	}
	const n = curve.points.length;
	if (n < 2) return;
	const points = curve.points.map((v, i) => [(i / (n - 1)) * width, y(v)] as const);
	area(plot, points, y(curve.grid?.includes(0) ? 0 : lo), plot.line, 0.3);
	glowLine(plot, points);
	label(plot, 'out', 4, 3);
	label(plot, 'in', width - 4, height - 3, { align: 'right', base: 'bottom' });
}
