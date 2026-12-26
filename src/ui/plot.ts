// A small picture on a card: a canvas in a recessed box that draws again when the box changes size. The pictures of
// the Rack (envelope.ts, wave.ts, transfer.ts, beatStrip.ts in this folder) draw on it, with the strokes, the nodes, the
// notes and the labels here, so they all look like one instrument. Every color comes from CSS (plot.css): the canvas's
// `color` is the line (the track color), `--plot-grid` the grid, `--plot-mark` what stands out from the line,
// `--plot-text` labels, so a picture follows the part's color and the theme as the DOM does.
import { parseCssColor } from '../shared/colors.ts';
import { cssContext, fitCanvas, roundRect } from './canvas.ts';
import { el } from './dom.ts';
import './plot.css';

export type Point = readonly [number, number];

/** A canvas ready to draw on in CSS pixels, with its size and the colors of its CSS. */
export interface Plot {
	readonly g: CanvasRenderingContext2D;
	readonly width: number;
	readonly height: number;
	/** The curve: the canvas's `color`, the track color in plot.css. */
	readonly line: string;
	readonly grid: string;
	/** A marker that must stand out from the curve: a threshold, a playhead, a note that changed. */
	readonly mark: string;
	/** Small labels, and what a picture shows faintly: the sound before the device. */
	readonly text: string;
	/** The display behind the picture. */
	readonly well: string;
	/** A label that has to be read first. */
	readonly ink: string;
	/** A white key and a black one. */
	readonly key: string;
	readonly blackKey: string;
	/** The font of the labels: a size in pixels before it makes a canvas font. */
	readonly family: string;
}

/** Sizes `canvas` to its box, clears it and reads its colors. */
export function beginPlot(canvas: HTMLCanvasElement): Plot {
	const width = Math.max(1, canvas.clientWidth);
	const height = Math.max(1, canvas.clientHeight);
	fitCanvas(canvas, width, height);
	const g = cssContext(canvas);
	g.clearRect(0, 0, width, height);
	g.lineJoin = 'round';
	const style = getComputedStyle(canvas);
	const read = (name: string) => style.getPropertyValue(name).trim() || style.color;
	return { g, width, height, line: style.color, grid: read('--plot-grid'), mark: read('--plot-mark'), text: read('--plot-text'), well: read('--plot-well'), ink: read('--plot-ink'), key: read('--plot-key'), blackKey: read('--plot-black-key'), family: style.fontFamily };
}

/** `color` at `share` (0 to 1) of its strength. */
export function faded(color: string, share: number): string {
	const [r, g, b, a] = parseCssColor(color);
	return `rgba(${r}, ${g}, ${b}, ${a * share})`;
}

/** Strokes a polyline through `points` (CSS pixels). */
export function polyline(g: CanvasRenderingContext2D, points: readonly Point[]): void {
	g.beginPath();
	points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
	g.stroke();
}

/** Fills the area under a polyline down to `floor`, in the current fill style. */
function fillUnder(g: CanvasRenderingContext2D, points: readonly Point[], floor: number): void {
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

/** Hairlines down at `xs` and across at `ys`. */
export function gridAt(plot: Plot, xs: readonly number[], ys: readonly number[] = [], color = plot.grid): void {
	const { g, width, height } = plot;
	g.strokeStyle = color;
	g.lineWidth = 1;
	const sharp = (v: number) => Math.round(v) + 0.5;
	for (const x of xs) polyline(g, [[sharp(x), 0], [sharp(x), height]]);
	for (const y of ys) polyline(g, [[0, sharp(y)], [width, sharp(y)]]);
}

/**
 * The area between a curve and `floor`, strongest at the curve and gone at the floor. A curve on both sides of the
 * floor (a wave around 0) is strong at both its ends.
 */
export function area(plot: Plot, points: readonly Point[], floor: number, color = plot.line, strength = 0.42): void {
	const { g } = plot;
	const ys = points.map(([, y]) => y);
	const [top, bottom] = [Math.min(floor, ...ys), Math.max(floor, ...ys)];
	if (bottom - top < 1) return;
	const wash = g.createLinearGradient(0, top, 0, bottom);
	const at = (floor - top) / (bottom - top);
	wash.addColorStop(0, faded(color, at > 0 ? strength : 0.03));
	wash.addColorStop(at, faded(color, 0.03));
	wash.addColorStop(1, faded(color, at < 1 ? strength : 0.03));
	g.fillStyle = wash;
	fillUnder(g, points, floor);
}

/** The curve a picture is about: a line with a soft glow around it (a second, wide and faint stroke: a canvas shadow costs far more). */
export function glowLine(plot: Plot, points: readonly Point[], color = plot.line, width = 2): void {
	const { g } = plot;
	g.setLineDash([]);
	g.strokeStyle = faded(color, 0.2);
	g.lineWidth = width * 3.2;
	polyline(g, points);
	g.strokeStyle = color;
	g.lineWidth = width;
	polyline(g, points);
}

/** The curve before the device, or a place it can reach: thin and dashed behind the curve. */
export function ghostLine(plot: Plot, points: readonly Point[], color = plot.text): void {
	const { g } = plot;
	g.setLineDash([2, 3]);
	g.strokeStyle = faded(color, 0.75);
	g.lineWidth = 1.25;
	polyline(g, points);
	g.setLineDash([]);
}

/** A dot of radius `r` at (x, y), filled with `fill` and ringed with `ring` when given. */
export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string): void {
	g.beginPath();
	g.arc(x, y, r, 0, Math.PI * 2);
	g.fillStyle = fill;
	g.fill();
	if (!ring) return;
	g.strokeStyle = ring;
	g.lineWidth = 1.5;
	g.stroke();
}

/** A place on a curve, often one the hand can take: a dark center in a bright ring, with a halo when `hot`. */
export function node(plot: Plot, x: number, y: number, color = plot.line, hot = false, r = 3.5): void {
	dot(plot.g, x, y, r + (hot ? 5 : 3), faded(color, hot ? 0.35 : 0.2));
	dot(plot.g, x, y, r, hot ? color : plot.well, color);
}

export type NoteLook = 'full' | 'faint' | 'hollow';

/** A note: a block with a light upper edge, `faint` for one before the device, `hollow` for one that is gone. */
export function noteBlock(plot: Plot, box: { x: number; y: number; w: number; h: number }, color: string, look: NoteLook = 'full', loud = 1): void {
	const { g } = plot;
	const [w, h] = [Math.max(2, box.w), Math.max(2, box.h)];
	const r = Math.min(2.5, h / 3);
	if (look === 'hollow') {
		roundRect(g, box.x + 0.5, box.y + 0.5, Math.max(1, w - 1), Math.max(1, h - 1), r);
		g.setLineDash([2, 2]);
		g.strokeStyle = faded(color, 0.9);
		g.lineWidth = 1;
		g.stroke();
		g.setLineDash([]);
		return;
	}
	const strength = look === 'faint' ? 0.5 : 0.4 + 0.6 * loud;
	const body = g.createLinearGradient(0, box.y, 0, box.y + h);
	body.addColorStop(0, faded(color, strength));
	body.addColorStop(1, faded(color, strength * 0.72));
	g.fillStyle = body;
	roundRect(g, box.x, box.y, w, h, r);
	g.fill();
	// Where the note starts, brighter: two notes that touch still read as two.
	if (look === 'full' && w > 5) {
		g.fillStyle = faded(plot.key, 0.55);
		roundRect(g, box.x, box.y, 2, h, 1);
		g.fill();
	}
}

/** The corner brackets of a chosen thing. */
export function brackets(plot: Plot, box: { x: number; y: number; w: number; h: number }, color: string): void {
	const { g } = plot;
	const arm = Math.min(7, box.w * 0.3, box.h * 0.3);
	g.strokeStyle = color;
	g.lineWidth = 1.5;
	for (const [x, dx] of [[box.x, 1], [box.x + box.w, -1]] as const) {
		for (const [y, dy] of [[box.y, 1], [box.y + box.h, -1]] as const) polyline(g, [[x, y + dy * arm], [x, y], [x + dx * arm, y]]);
	}
}

export interface LabelLook {
	align?: CanvasTextAlign;
	base?: CanvasTextBaseline;
	color?: string;
	size?: number;
	bold?: boolean;
	/** The most room it has: a longer text is squeezed. */
	most?: number;
}

/** A small text in the font of the devices. */
export function label(plot: Plot, text: string, x: number, y: number, look: LabelLook = {}): void {
	const { g } = plot;
	g.font = `${look.bold ? 600 : 400} ${look.size ?? 9}px ${plot.family}`;
	g.textAlign = look.align ?? 'left';
	g.textBaseline = look.base ?? 'top';
	g.fillStyle = look.color ?? plot.text;
	g.fillText(text, x, y, look.most);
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
 * A box with a canvas that `draw` paints: once on the next frame, again on every change of the box's size, when the
 * labels' font has loaded, and on `redraw()`. `className` is added to the box for the card's layout.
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
	if (document.fonts.status === 'loading') void document.fonts.ready.then(redraw);
	return { root, canvas, redraw, dispose: () => observer.disconnect() };
}
