// A wave picture: values over time, left to right, on a scale from `range[0]` (bottom) to `range[1]` (top). A wave
// before a device can stand faintly behind the wave after it (`ghost`), steps can be drawn as stairs (a bit crusher),
// and a dot can ride the wave at a place across it (an LFO now).
import { beginPlot, dot, polyline } from './plot.ts';

export interface WavePicture {
	readonly values: readonly number[];
	/** The scale: [-1, 1] for a sound, [0, 1] for a signal, or a knob's range. */
	readonly range: readonly [number, number];
	/** Another wave behind it, dashed in the grid color: the wave before the device. */
	readonly ghost?: readonly number[];
	/** Held from one value to the next, as stairs, instead of joined. */
	readonly stepped?: boolean;
	/** Values on the scale that get a grid line across (0 of a sound). */
	readonly grid?: readonly number[];
	/** A dot at this place across, 0 to 1, on the wave, in the marker color. */
	readonly at?: number;
}

function points(values: readonly number[], stepped: boolean, width: number, y: (v: number) => number): [number, number][] {
	const n = values.length;
	if (!stepped) return values.map((v, i) => [(i / Math.max(1, n - 1)) * width, y(v)]);
	return values.flatMap((v, i): [number, number][] => [
		[(i / n) * width, y(v)],
		[((i + 1) / n) * width, y(v)],
	]);
}

/** The value of the wave at `at` (0 to 1 across), as the picture joins or holds it. */
export function waveValueAt(values: readonly number[], at: number, stepped = false): number {
	const n = values.length;
	if (!n) return 0;
	const f = Math.min(1, Math.max(0, at));
	// Both indexes are clamped to 0..n-1 of a non-empty list, so the reads are there.
	if (stepped) return values[Math.min(n - 1, Math.floor(f * n))] ?? 0;
	const i = f * (n - 1);
	const below = Math.floor(i);
	const lo = values[below] ?? 0;
	const hi = values[Math.min(n - 1, below + 1)] ?? 0;
	return lo + (hi - lo) * (i - below);
}

export function drawWave(canvas: HTMLCanvasElement, wave: WavePicture): void {
	const { g, width, height, line, grid, mark } = beginPlot(canvas);
	const [lo, hi] = wave.range;
	const pad = 3;
	const y = (v: number) => pad + (1 - (v - lo) / (hi - lo || 1)) * (height - 2 * pad);
	g.strokeStyle = grid;
	g.lineWidth = 1;
	for (const v of wave.grid ?? []) polyline(g, [[0, y(v)], [width, y(v)]]);
	if (wave.ghost?.length) {
		g.setLineDash([3, 3]);
		polyline(g, points(wave.ghost, false, width, y));
		g.setLineDash([]);
	}
	g.strokeStyle = line;
	g.lineWidth = 2;
	polyline(g, points(wave.values, wave.stepped ?? false, width, y));
	if (wave.at !== undefined) dot(g, wave.at * width, y(waveValueAt(wave.values, wave.at, wave.stepped)), 3.5, mark, grid);
}
