// Three small plots of the sound devices: a response over the frequencies, the bytes of a formula as a raster, and
// where a sound goes with its level on each way.
import { roundRect } from './canvas.ts';
import { beginPlot, fillUnder, polyline } from './plot.ts';

export interface ResponsePicture {
	/** What is left of each frequency, 0 to 1, evenly over a log scale of 20 Hz to 20 kHz. */
	levels: readonly number[];
	/** Other responses behind it, faint: the ends of a sweep. */
	ghosts?: readonly (readonly number[])[];
}

export function drawResponse(canvas: HTMLCanvasElement, { levels, ghosts = [] }: ResponsePicture): void {
	const { g, width, height, line, grid } = beginPlot(canvas);
	const points = (list: readonly number[]) => list.map((v, i) => [(i / (list.length - 1)) * width, 4 + (1 - v) * (height - 8)] as const);
	g.strokeStyle = grid;
	g.lineWidth = 1;
	// 100 Hz, 1 kHz and 10 kHz.
	for (const hz of [100, 1000, 10000]) {
		const x = (Math.log10(hz / 20) / 3) * width;
		polyline(g, [[x, 0], [x, height]]);
	}
	g.fillStyle = g.strokeStyle = line;
	g.globalAlpha = 0.18;
	fillUnder(g, points(levels), height);
	g.globalAlpha = 0.4;
	for (const ghost of ghosts) polyline(g, points(ghost));
	g.globalAlpha = 1;
	g.lineWidth = 2;
	polyline(g, points(levels));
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

export function drawRoute(canvas: HTMLCanvasElement, ways: readonly Way[]): void {
	const { g, width, height, line, grid, text } = beginPlot(canvas);
	const from = { x: 8, y: height / 2 };
	const end = width - 48;
	g.font = '10px sans-serif';
	g.textBaseline = 'middle';
	ways.forEach((way, i) => {
		const y = ((i + 0.5) / ways.length) * height;
		g.strokeStyle = way.level > 0 ? line : grid;
		g.lineWidth = way.level > 0 ? Math.min(8, 1 + way.level * 5) : 1;
		g.globalAlpha = way.level > 0 ? 0.85 : 1;
		g.beginPath();
		g.moveTo(from.x, from.y);
		g.bezierCurveTo(from.x + (end - from.x) / 2, from.y, from.x + (end - from.x) / 2, y, end, y);
		g.stroke();
		g.globalAlpha = 1;
		g.fillStyle = grid;
		roundRect(g, end, y - 8, 44, 16, 3);
		g.fill();
		g.fillStyle = text;
		g.fillText(way.to, end + 4, y, 38);
	});
	g.fillStyle = line;
	roundRect(g, 3, from.y - 8, 10, 16, 3);
	g.fill();
}

interface OperatorWire {
	from: number;
	to: number;
	index: number;
}

/** FM operators as numbered circles, a column per step from the sound at the right (0), a line for each wire. */
export function drawOperators(canvas: HTMLCanvasElement, wires: readonly OperatorWire[], depths: ReadonlyMap<number, number>): void {
	const { g, width, height, line, text } = beginPlot(canvas);
	const columns = Math.max(1, ...depths.values());
	const at = new Map([...depths].map(([node, depth]) => {
		const column = [...depths].filter(([, d]) => d === depth).map(([n]) => n);
		return [node, { x: width - 16 - (depth / columns) * (width - 32), y: ((column.indexOf(node) + 0.5) / column.length) * height }] as const;
	}));
	const RADIUS = 9;
	g.strokeStyle = line;
	for (const { from, to, index } of wires) {
		const [a, b] = [at.get(from), at.get(to)];
		if (!a || !b) continue;
		g.lineWidth = Math.min(6, 1 + Math.abs(index) * 0.6);
		g.globalAlpha = 0.75;
		g.beginPath();
		// An operator into itself is a loop over it.
		if (from === to) g.arc(a.x, a.y - RADIUS, RADIUS * 0.8, 0, 2 * Math.PI);
		else {
			g.moveTo(a.x, a.y);
			g.lineTo(b.x, b.y);
		}
		g.stroke();
	}
	g.globalAlpha = 1;
	g.lineWidth = 1.5;
	g.font = '10px sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	for (const [node, { x, y }] of at) {
		g.beginPath();
		g.arc(x, y, RADIUS + (node ? 0 : 2), 0, 2 * Math.PI);
		// The wires end at the circle's edge: its inside is cut out of them.
		g.globalCompositeOperation = 'destination-out';
		g.fill();
		g.globalCompositeOperation = 'source-over';
		g.stroke();
		g.fillStyle = text;
		g.fillText(node ? String(node) : 'out', x, y + 0.5);
	}
	g.textAlign = 'start';
}
