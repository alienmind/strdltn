// The pump scope under each strip's faders: the chain's level of the last 48 frames, scrolling from right to left, in
// the track color. Drawn at most once per animation frame, only the scopes that got a new level, at a size kept from a
// ResizeObserver (a size read while drawing forces a layout after the page's DOM writes).

/** The last levels of each chain, newest last. */
const HISTORY = 48;

interface Scope {
	width: number;
	height: number;
	color: string;
	/** A new level came, or the size changed, since the last draw. */
	dirty: boolean;
}

export class PumpScopes {
	private readonly histories = new Map<string, number[]>();
	private readonly scopes = new Map<HTMLCanvasElement, Scope>();
	private frame = 0;
	private shown = true;
	/** `old-scopes`: drawn on every message with the size and color read and the store set each time. For a measurement. */
	legacy = false;
	/** `scopes-dpr1`: one store pixel per CSS pixel. */
	lowRes = false;
	private readonly resize = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const scope = this.scopes.get(entry.target as HTMLCanvasElement);
			if (!scope) continue;
			scope.width = entry.contentRect.width;
			scope.height = entry.contentRect.height;
			scope.color = getComputedStyle(entry.target).color;
			scope.dirty = true;
		}
		this.schedule();
	});

	constructor(private readonly strips: HTMLElement) {}

	/** A new scope canvas of a strip. Its first picture is the flat line. */
	add(canvas: HTMLCanvasElement): void {
		this.scopes.set(canvas, { width: 0, height: 0, color: '', dirty: true });
		this.resize.observe(canvas);
	}

	/** Hidden scopes keep no history and draw nothing. */
	show(on: boolean): void {
		this.shown = on;
		if (!on) this.histories.clear();
	}

	/** One level of a chain (`label` as the notes carry it). `canvas`: its strip's scope, when the chain has `._scope()`. */
	push(label: string, level: number, canvas: HTMLCanvasElement | null): void {
		if (!this.shown) return;
		const history = this.histories.get(label) ?? [];
		history.push(level);
		if (history.length > HISTORY) history.shift();
		this.histories.set(label, history);
		if (!canvas) return;
		if (this.legacy) return drawWave(canvas, history, legacySize(canvas));
		const scope = this.scopes.get(canvas);
		if (!scope) return;
		scope.dirty = true;
		histories.set(canvas, history);
		this.schedule();
	}

	/** The song stopped: every line goes flat. */
	flat(): void {
		this.histories.clear();
		for (const canvas of this.strips.querySelectorAll<HTMLCanvasElement>('canvas.scope')) {
			histories.delete(canvas);
			const scope = this.scopes.get(canvas);
			if (scope) scope.dirty = true;
		}
		this.schedule();
	}

	private schedule(): void {
		if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
	}

	private draw(): void {
		this.frame = 0;
		for (const [canvas, scope] of this.scopes) {
			if (!canvas.isConnected) {
				this.resize.unobserve(canvas);
				this.scopes.delete(canvas);
				continue;
			}
			if (!scope.dirty || !scope.width) continue;
			scope.dirty = false;
			const ratio = this.lowRes ? 1 : devicePixelRatio;
			drawWave(canvas, histories.get(canvas) ?? [], { width: Math.max(1, Math.round(scope.width * ratio)), height: Math.max(1, Math.round(scope.height * ratio)), ratio, color: scope.color });
		}
	}
}

/** The history a canvas shows, by canvas, so a draw needs no lookup of its chain. */
const histories = new WeakMap<HTMLCanvasElement, number[]>();

interface WaveSize {
	/** Store pixels. */
	width: number;
	height: number;
	ratio: number;
	color: string;
	/** Set the store even when its size is the same (the old way, which clears and reallocates it). */
	realloc?: boolean;
}

function legacySize(canvas: HTMLCanvasElement): WaveSize {
	const ratio = devicePixelRatio;
	return { width: Math.max(1, canvas.clientWidth * ratio), height: Math.max(1, canvas.clientHeight * ratio), ratio, color: getComputedStyle(canvas).color, realloc: true };
}

/** A pump line with a soft vertical gradient fill beneath it, from the bottom up. */
function drawWave(canvas: HTMLCanvasElement, history: number[], size: WaveSize): void {
	if (!canvas.isConnected) return;
	const { width, height, ratio, color } = size;
	if (size.realloc || canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	const g = canvas.getContext('2d')!;
	g.clearRect(0, 0, width, height);
	const points = history.length > 1 ? history : [0, 0];
	const bottom = height - 2 * ratio;
	const coords = points.map((value, i) => ({
		x: width - ((points.length - 1 - i) / (HISTORY - 1)) * width,
		y: bottom - Math.min(1, value) * (bottom - 2 * ratio),
	}));
	const first = coords[0];
	const last = coords.at(-1);
	if (history.length > 1 && first && last) {
		g.beginPath();
		g.moveTo(first.x, bottom);
		coords.forEach((p) => g.lineTo(p.x, p.y));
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
	coords.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
	g.stroke();
}
