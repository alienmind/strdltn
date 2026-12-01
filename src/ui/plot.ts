// A small picture on a card: a canvas in a recessed box that draws again when the box changes size. The pictures of
// the Rack (envelope.ts, wave.ts, transfer.ts, beatStrip.ts in this folder) draw on it. Every color comes from CSS
// (plot.css): the canvas's `color` is the line (the track color), `--plot-grid` the grid, `--plot-mark` a marker,
// `--plot-text` labels, so a picture follows the part's color and the theme as the DOM does.
import { cssContext, fitCanvas } from './canvas.ts';
import { el } from './dom.ts';
import './plot.css';

/** A canvas ready to draw on in CSS pixels, with its size and the colors of its CSS. */
export interface Plot {
	readonly g: CanvasRenderingContext2D;
	readonly width: number;
	readonly height: number;
	/** The curve: the canvas's `color`, the track color in plot.css. */
	readonly line: string;
	readonly grid: string;
	/** A marker that must stand out from the curve: a threshold, a playhead. */
	readonly mark: string;
	/** Small labels and beat lines. */
	readonly text: string;
}

/** Sizes `canvas` to its box, clears it and reads its colors. */
export function beginPlot(canvas: HTMLCanvasElement): Plot {
	const width = Math.max(1, canvas.clientWidth);
	const height = Math.max(1, canvas.clientHeight);
	fitCanvas(canvas, width, height);
	const g = cssContext(canvas);
	g.clearRect(0, 0, width, height);
	const style = getComputedStyle(canvas);
	const read = (name: string) => style.getPropertyValue(name).trim() || style.color;
	return { g, width, height, line: style.color, grid: read('--plot-grid'), mark: read('--plot-mark'), text: read('--plot-text') };
}

/** Strokes a polyline through `points` (CSS pixels). */
export function polyline(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
	g.beginPath();
	points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
	g.stroke();
}

/** Fills the area under a polyline down to `floor`, in the current fill style. */
export function fillUnder(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], floor: number): void {
	const first = points[0];
	const last = points.at(-1);
	if (points.length < 2 || !first || !last) return;
	g.beginPath();
	g.moveTo(first[0], floor);
	for (const [x, y] of points) g.lineTo(x, y);
	g.lineTo(last[0], floor);
	g.closePath();
	g.fill();
}

/** A dot of radius `r` at (x, y), filled with `fill` and ringed with `ring` when given. */
export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string): void {
	g.beginPath();
	g.arc(x, y, r, 0, Math.PI * 2);
	g.fillStyle = fill;
	g.fill();
	if (!ring) return;
	g.strokeStyle = ring;
	g.lineWidth = 1;
	g.stroke();
}

export interface PlotBox {
	/** The box to put in the card: its size is set by the card's CSS. */
	readonly root: HTMLElement;
	readonly canvas: HTMLCanvasElement;
	/** Draws again now. */
	redraw(): void;
	/** Stops listening for size changes. */
	dispose(): void;
}

/**
 * A box with a canvas that `draw` paints: once on the next frame, again on every change of the box's size, and on
 * `redraw()`. `className` is added to the box for the card's layout.
 */
export function plotBox(className: string, title: string, draw: (canvas: HTMLCanvasElement) => void): PlotBox {
	const root = el('div', `plot-box ${className}`);
	const canvas = root.appendChild(el('canvas', 'plot'));
	canvas.title = title;
	const redraw = () => {
		// A box not in the page yet has no size: it draws when the observer sees it get one.
		if (canvas.isConnected && canvas.clientWidth > 0) draw(canvas);
	};
	const observer = new ResizeObserver(redraw);
	observer.observe(root);
	requestAnimationFrame(redraw);
	return { root, canvas, redraw, dispose: () => observer.disconnect() };
}
