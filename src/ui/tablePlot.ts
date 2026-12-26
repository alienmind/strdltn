// A wavetable drawn as a stack of its frames going back, as the display of a wavetable synth: the frame read now in the
// track color, the frames a modulation reaches brighter than the rest. The waves are an example (a sine that becomes a
// saw, then a square): the frames of a loaded table are not known here.
import { beginPlot, polyline } from './plot.ts';

export interface TablePicture {
	/** The place read, 0 (front) to 1 (back). */
	at: number;
	/** The places a modulation reaches. */
	reach: readonly [number, number];
}

const FRAMES = 15;
const POINTS = 49;

function frameAt(place: number, t: number): number {
	const sine = Math.sin(2 * Math.PI * t);
	const saw = 1 - 2 * t;
	const square = t < 0.5 ? 0.9 : -0.9;
	return place < 0.5 ? sine + (saw - sine) * place * 2 : saw + (square - saw) * (place - 0.5) * 2;
}

export function drawTable(canvas: HTMLCanvasElement, { at, reach }: TablePicture): void {
	const { g, width, height, line, text } = beginPlot(canvas);
	const [backX, backY] = [width * 0.24, height * 0.42];
	const [w, tall] = [width - backX - 10, height * 0.19];
	const frame = (place: number) =>
		Array.from({ length: POINTS }, (_, i) => {
			const t = i / (POINTS - 1);
			return [5 + place * backX + t * w, height - 7 - tall - place * backY - frameAt(place, t) * tall] as const;
		});
	g.lineWidth = 1;
	for (let i = FRAMES - 1; i >= 0; i--) {
		const place = i / (FRAMES - 1);
		const reached = place >= reach[0] - 0.02 && place <= reach[1] + 0.02;
		g.strokeStyle = reached ? line : text;
		g.globalAlpha = reached ? 0.55 : 0.3;
		polyline(g, frame(place));
	}
	g.globalAlpha = 1;
	g.strokeStyle = line;
	g.lineWidth = 2.5;
	polyline(g, frame(Math.min(1, Math.max(0, at))));
}
