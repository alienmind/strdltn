// The pump scope under each strip's faders: the chain's level of the last frames, scrolling from right to left, in the
// track color (the canvas's CSS `color`). The levels come about 20 times a second; a scope is drawn at most once per
// animation frame, and only when it got a new level or a new size. The size and the color come from a ResizeObserver,
// and the color again from themeColors' change, never read while drawing: a read of the layout after the page wrote to
// the DOM forces a layout.
import { pumpPoints, pushLevel } from '../shared/pump.ts';
import { fitCanvas, pixelRatio, themeColors } from '../ui/canvas.ts';

/** The colors a scope's `color` falls back to, each from a `.probe-<name>` rule of mixer.css: a theme change moves them. */
const PROBES = ['scope-on', 'scope-off'] as const;

interface Scope {
	/** The label of the chain whose levels it shows; undefined for a chain without `._scope()`, which shows the flat line. */
	key?: string;
	/** CSS pixels, 0 until the observer measured it. */
	width: number;
	height: number;
	color: string;
	/** A new level or a new size since the last draw. */
	dirty: boolean;
}

export class PumpScopes {
	private histories = new Map<string, number[]>();
	private readonly scopes = new Map<HTMLCanvasElement, Scope>();
	private frame = 0;
	private readonly resize = new ResizeObserver((entries) => {
		for (const entry of entries) this.measured(entry);
		this.schedule();
	});

	constructor() {
		themeColors(PROBES, document.body, () => this.recolor());
	}

	/** A strip's scope canvas. `key`: the label of the chain it follows (as `push` names it), none when the chain has no scope. */
	add(canvas: HTMLCanvasElement, key?: string): void {
		this.scopes.set(canvas, { key, width: 0, height: 0, color: '', dirty: true });
		this.resize.observe(canvas);
	}

	/** One level of the chain labelled `key`. */
	push(key: string, level: number): void {
		let history = this.histories.get(key);
		if (!history) this.histories.set(key, (history = []));
		pushLevel(history, level);
		for (const scope of this.scopes.values()) if (scope.key === key) scope.dirty = true;
		this.schedule();
	}

	/** The song stopped: every line goes flat. */
	flat(): void {
		this.histories = new Map();
		for (const scope of this.scopes.values()) scope.dirty = true;
		this.schedule();
	}

	/** The theme changed: each scope's color is read again. */
	private recolor(): void {
		for (const [canvas, scope] of this.scopes) {
			scope.color = getComputedStyle(canvas).color;
			scope.dirty = true;
		}
		this.schedule();
	}

	private measured(entry: ResizeObserverEntry): void {
		const canvas = entry.target;
		if (!(canvas instanceof HTMLCanvasElement)) return;
		const scope = this.scopes.get(canvas);
		if (!scope) return;
		scope.width = entry.contentRect.width;
		scope.height = entry.contentRect.height;
		scope.color = getComputedStyle(canvas).color;
		scope.dirty = true;
	}

	private schedule(): void {
		if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
	}

	/** Draws the scopes that changed and forgets the ones a redraw of the strips took out. */
	private draw(): void {
		this.frame = 0;
		for (const [canvas, scope] of this.scopes) {
			if (!canvas.isConnected) {
				this.resize.unobserve(canvas);
				this.scopes.delete(canvas);
				continue;
			}
			if (!scope.dirty || !scope.width || !scope.height) continue;
			scope.dirty = false;
			fitCanvas(canvas, scope.width, scope.height);
			const g = canvas.getContext('2d');
			if (g) drawWave(g, (scope.key !== undefined && this.histories.get(scope.key)) || [], scope.color);
		}
	}
}

/** A pump line with a soft vertical gradient fill beneath it, from the bottom up. In store pixels. */
function drawWave(g: CanvasRenderingContext2D, history: readonly number[], color: string): void {
	const { width, height } = g.canvas;
	const ratio = pixelRatio();
	const inset = 2 * ratio;
	const bottom = height - inset;
	const points = pumpPoints(history, width, height, inset);
	g.clearRect(0, 0, width, height);
	const first = points[0];
	const last = points.at(-1);
	if (history.length > 1 && first && last) {
		g.beginPath();
		g.moveTo(first.x, bottom);
		for (const p of points) g.lineTo(p.x, p.y);
		g.lineTo(last.x, bottom);
		g.closePath();
		const fill = g.createLinearGradient(0, 0, 0, bottom);
		fill.addColorStop(0, color);
		fill.addColorStop(1, 'transparent');
		g.save();
		g.globalAlpha = 0.28;
		g.fillStyle = fill;
		g.fill();
		g.restore();
	}
	g.strokeStyle = color;
	g.lineWidth = 1.5 * ratio;
	g.beginPath();
	points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
	g.stroke();
}
