// Three small plots of the sound devices: a response over the frequencies, the bytes of a formula as a raster, and
// where a sound goes with its level on each way.
import { roundRect } from './canvas.ts';
import { area, beginPlot, dot, faded, ghostLine, glowLine, gridAt, label, node, type Plot } from './plot.ts';

export interface ResponsePicture {
	/** What is left of each frequency, 0 to 1, evenly over a log scale of 20 Hz to 20 kHz. */
	levels: readonly number[];
	/** Other responses behind it, faint: the ends of a sweep. */
	ghosts?: readonly (readonly number[])[];
}

/** The places of a log scale of 20 Hz to 20 kHz that get a line, and a name when they are round. */
const DECADES: readonly (readonly [number, string])[] = [[50, ''], [100, '100'], [200, ''], [500, ''], [1000, '1k'], [2000, ''], [5000, ''], [10000, '10k']];

export function drawResponse(canvas: HTMLCanvasElement, { levels, ghosts = [] }: ResponsePicture): void {
	const plot = beginPlot(canvas);
	const { width, height } = plot;
	const x = (hz: number) => (Math.log10(hz / 20) / 3) * width;
	const points = (list: readonly number[]) => list.map((v, i) => [(i / (list.length - 1)) * width, 6 + (1 - v) * (height - 10)] as const);
	gridAt(plot, DECADES.map(([hz]) => x(hz)), [6]);
	for (const [hz, name] of DECADES) if (name) label(plot, name, x(hz) + (hz > 5000 ? -3 : 3), height - 3, { base: 'bottom', align: hz > 5000 ? 'right' : 'left' });
	area(plot, points(levels), height);
	for (const ghost of ghosts) ghostLine(plot, points(ghost), plot.mark);
	glowLine(plot, points(levels));
}

export function drawRaster(canvas: HTMLCanvasElement, { bytes, columns }: { bytes: readonly number[]; columns: number }): void {
	const { g, width, height, line } = beginPlot(canvas);
	const rows = Math.ceil(bytes.length / columns);
	const [w, h] = [width / columns, height / rows];
	g.fillStyle = line;
	bytes.forEach((byte, i) => {
		g.globalAlpha = byte / 255;
		// Half a pixel over, so no line shows between two cells.
		g.fillRect((i % columns) * w, Math.floor(i / columns) * h, w + 0.5, h + 0.5);
	});
	g.globalAlpha = 1;
}

export interface Way {
	to: string;
	/** How much goes there, 0 to 1 and over: the thickness of the line. */
	level: number;
}

/** The plug at the end of a wire. */
function jack(plot: Plot, text: string, x: number, y: number, w: number, on: boolean): void {
	const { g } = plot;
	g.fillStyle = plot.well;
	g.strokeStyle = on ? plot.line : plot.grid;
	g.lineWidth = 1;
	roundRect(g, x + 0.5, y - 8.5, w, 17, 4);
	g.fill();
	g.stroke();
	label(plot, text, x + w / 2, y + 0.5, { align: 'center', base: 'middle', bold: true, color: on ? plot.ink : plot.text, most: w - 6 });
}

export function drawRoute(canvas: HTMLCanvasElement, ways: readonly Way[]): void {
	const plot = beginPlot(canvas);
	const { g, width, height, line, grid } = plot;
	const from = { x: 12, y: height / 2 };
	const end = width - 52;
	ways.forEach((way, i) => {
		const y = ((i + 0.5) / ways.length) * height;
		const wire = (color: string, thick: number) => {
			g.strokeStyle = color;
			g.lineWidth = thick;
			g.beginPath();
			g.moveTo(from.x, from.y);
			g.bezierCurveTo(from.x + (end - from.x) / 2, from.y, from.x + (end - from.x) / 2, y, end, y);
			g.stroke();
		};
		const thick = Math.min(8, 1.5 + way.level * 3.5);
		if (way.level > 0) wire(faded(line, 0.2), thick + 5);
		wire(way.level > 0 ? line : grid, way.level > 0 ? thick : 1);
		jack(plot, way.to, end, y, 46, way.level > 0);
	});
	node(plot, from.x, from.y, line, true, 4);
}

interface OperatorWire {
	from: number;
	to: number;
	index: number;
}

/** FM operators as numbered circles, a column per step from the sound at the right (0), a line for each wire. */
export function drawOperators(canvas: HTMLCanvasElement, wires: readonly OperatorWire[], depths: ReadonlyMap<number, number>): void {
	const plot = beginPlot(canvas);
	const { g, width, height, line, mark } = plot;
	const columns = Math.max(1, ...depths.values());
	const RADIUS = 10;
	const at = new Map([...depths].map(([node, depth]) => {
		const column = [...depths].filter(([, d]) => d === depth).map(([n]) => n);
		return [node, { x: width - 20 - (depth / columns) * (width - 40), y: ((column.indexOf(node) + 0.5) / column.length) * height }] as const;
	}));
	for (const { from, to, index } of wires) {
		const [a, b] = [at.get(from), at.get(to)];
		if (!a || !b) continue;
		g.beginPath();
		// An operator into itself is a loop over it.
		if (from === to) g.arc(a.x, a.y - RADIUS, RADIUS * 0.8, 0, 2 * Math.PI);
		else {
			g.moveTo(a.x, a.y);
			g.lineTo(b.x, b.y);
		}
		const thick = Math.min(6, 1.25 + Math.abs(index) * 0.6);
		g.strokeStyle = faded(line, 0.2);
		g.lineWidth = thick + 4;
		g.stroke();
		g.strokeStyle = line;
		g.lineWidth = thick;
		g.stroke();
	}
	for (const [operator, { x, y }] of at) {
		// The wires end at the circle's edge.
		dot(g, x, y, RADIUS + (operator ? 0 : 3), plot.well, operator ? line : mark);
		label(plot, operator ? String(operator) : 'out', x, y + 0.5, { align: 'center', base: 'middle', bold: true, size: operator ? 11 : 9, color: plot.ink });
	}
}
