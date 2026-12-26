// A wavetable drawn as a stack of its frames going back, as the display of a wavetable synth: the frame read now in the
// track color, the frames a modulation reaches brighter than the rest. The waves are an example (a sine that becomes a
// saw, then a square): the frames of a loaded table are not known here.
import { beginPlot, faded, glowLine, label, node, polyline } from './plot.ts';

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
	const plot = beginPlot(canvas);
	const { g, width, height } = plot;
	const [backX, backY] = [width * 0.24, height * 0.42];
	const [w, tall] = [width - backX - 16, height * 0.19];
	const frame = (place: number) =>
		Array.from({ length: POINTS }, (_, i) => {
			const t = i / (POINTS - 1);
			return [8 + place * backX + t * w, height - 7 - tall - place * backY - frameAt(place, t) * tall] as const;
		});
	for (let i = FRAMES - 1; i >= 0; i--) {
		const place = i / (FRAMES - 1);
		const reached = place >= reach[0] - 0.02 && place <= reach[1] + 0.02;
		const points = frame(place);
		// Each frame hides what is behind it, as a solid slice of the table.
		g.fillStyle = faded(plot.well, 0.72);
		g.beginPath();
		for (const [x, y] of points) g.lineTo(x, y);
		g.closePath();
		g.fill();
		g.strokeStyle = faded(reached ? plot.line : plot.text, reached ? 0.7 : 0.3 + 0.2 * (1 - place));
		g.lineWidth = 1;
		polyline(g, points);
	}
	const now = frame(Math.min(1, Math.max(0, at)));
	glowLine(plot, now, plot.line, 2.25);
	const [x, y] = now[0] ?? [0, 0];
	node(plot, x, y, plot.mark, false, 2.5);
	label(plot, String(Math.round(at * 100)), width - 4, 3, { align: 'right', color: plot.mark, bold: true });
}
