// The display of an oscillator: two turns of its wave over the harmonics it is made of, as Live's Operator and Analog
// show theirs. A pattern of synths gets a pane for each.
import { harmonicsOf, supersawVoices, type Synth, wavePoints } from '../shared/rack/soundWave.ts';
import { area, beginPlot, faded, glowLine, gridAt, label, noteBlock, type Plot, polyline } from './plot.ts';

const PAD = 6;
/** The room of the name over a wave. */
const HEAD = 15;
/** The widest a pane may be for its harmonics to be left out: under this they are hairlines. */
const NARROW = 90;
/** The quietest level drawn, in dB: a triangle's harmonics fall fast, and on a plain scale only two would show. */
const FLOOR = -48;

interface Pane {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
}

function drawTurns(plot: Plot, wave: string, pane: Pane): void {
	const { g } = plot;
	const middle = pane.y + pane.h / 2;
	const place = (values: readonly number[]) => values.map((v, i) => [pane.x + (i / (values.length - 1)) * pane.w, middle - v * (pane.h / 2 - 2)] as const);
	g.strokeStyle = faded(plot.text, 0.5);
	g.lineWidth = 1;
	polyline(g, [[pane.x, Math.round(middle) + 0.5], [pane.x + pane.w, Math.round(middle) + 0.5]]);
	if (wave === 'supersaw') {
		g.strokeStyle = faded(plot.line, 0.3);
		for (const voice of supersawVoices(97)) polyline(g, place(voice));
	}
	const line = place(wavePoints(wave));
	area(plot, line, middle, plot.line, 0.38);
	glowLine(plot, line);
}

function drawHarmonics(plot: Plot, wave: string, pane: Pane): void {
	const levels = harmonicsOf(wave, Math.min(32, Math.floor(pane.w / 8)));
	const w = pane.w / levels.length;
	levels.forEach((level, i) => {
		const loud = level > 0 ? Math.max(0, 1 - (20 * Math.log10(level)) / FLOOR) : 0;
		const x = pane.x + i * w + 1;
		plot.g.fillStyle = faded(plot.grid, 0.55);
		plot.g.fillRect(x, pane.y, w - 2, pane.h);
		if (loud > 0) noteBlock(plot, { x, y: pane.y + (1 - loud) * pane.h, w: w - 2, h: loud * pane.h }, i ? plot.line : plot.mark);
	});
}

export function drawSynths(canvas: HTMLCanvasElement, synths: readonly Synth[]): void {
	const plot = beginPlot(canvas);
	const { width, height } = plot;
	const each = width / Math.max(1, synths.length);
	synths.forEach(({ name, wave }, i) => {
		const pane = { x: i * each + PAD, w: each - 2 * PAD };
		label(plot, name, pane.x, 4, { bold: true, size: 10, color: plot.ink, most: pane.w });
		const bars = pane.w < NARROW ? 0 : Math.round(height * 0.28);
		const floor = height - PAD - (bars ? bars + 8 : 0);
		drawTurns(plot, wave, { ...pane, y: HEAD + 2, h: floor - HEAD - 2 });
		if (bars) drawHarmonics(plot, wave, { ...pane, y: height - PAD - bars, h: bars });
	});
	gridAt(plot, synths.slice(1).map((_, i) => (i + 1) * each));
}
