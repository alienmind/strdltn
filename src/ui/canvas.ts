// Canvas helpers shared by the pages that draw: a backing store sharp on a high-density screen, a rounded rectangle,
// and the theme's colors read from CSS so a canvas follows a theme change as the DOM does.
import { el } from './dom.ts';
import './canvas.css';

/** The screen's pixels per CSS pixel. */
export function pixelRatio(): number {
	return window.devicePixelRatio || 1;
}

/**
 * Gives `canvas` a backing store of `width` by `height` CSS pixels at the screen's density. Returns true when the size
 * changed (which also clears it). `style` also sets the CSS size, for a canvas whose size is not set by its layout.
 */
export function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number, style = false): boolean {
	const ratio = pixelRatio();
	const pw = Math.max(1, Math.round(width * ratio));
	const ph = Math.max(1, Math.round(height * ratio));
	if (style) {
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;
	}
	if (canvas.width === pw && canvas.height === ph) return false;
	canvas.width = pw;
	canvas.height = ph;
	return true;
}

/** The canvas's 2D context, scaled so the drawing code works in CSS pixels. */
export function cssContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const g = canvas.getContext('2d');
	if (!g) throw new Error('no 2d context');
	const ratio = pixelRatio();
	g.setTransform(ratio, 0, 0, ratio, 0, 0);
	return g;
}

/** Starts a path of a rectangle with round corners. The radius is kept to what fits. */
export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
	const radius = Math.max(0, Math.min(r, w / 2, h / 2));
	g.beginPath();
	g.moveTo(x + radius, y);
	g.arcTo(x + w, y, x + w, y + h, radius);
	g.arcTo(x + w, y + h, x, y + h, radius);
	g.arcTo(x, y + h, x, y, radius);
	g.arcTo(x, y, x + w, y, radius);
	g.closePath();
}

/** Diagonal stripes `gap` pixels apart over a rectangle, in the current stroke style: the look of something read-only. */
export function hatch(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gap = 6): void {
	g.save();
	g.beginPath();
	g.rect(x, y, w, h);
	g.clip();
	g.beginPath();
	for (let d = -h; d < w; d += gap) {
		g.moveTo(x + d, y + h);
		g.lineTo(x + d + h, y);
	}
	g.stroke();
	g.restore();
}

/** Milliseconds between two looks at the theme: VS Code sends no event to a webview when the theme changes. */
const THEME_POLL = 2000;

/**
 * The colors a canvas needs, read from CSS. Each name gets a hidden `<span class="probe-<name>">` in `host`, and the
 * page's stylesheet gives that class a `color` (a theme variable or a token). `changed` runs when the theme changes.
 * `stop` ends the polling, for a view that is taken out of its page.
 */
export function themeColors<const Name extends string>(names: readonly Name[], host: HTMLElement, changed: () => void): { readonly current: Record<Name, string>; stop(): void } {
	const box = host.appendChild(el('div', 'probes'));
	const spans = names.map((name) => [name, box.appendChild(el('span', `probe-${name}`))] as const);
	const read = () => Object.fromEntries(spans.map(([name, span]) => [name, getComputedStyle(span).color])) as Record<Name, string>;
	const state = { current: read(), stop: () => clearInterval(timer) };
	const timer = setInterval(() => {
		const next = read();
		if (JSON.stringify(next) === JSON.stringify(state.current)) return;
		state.current = next;
		changed();
	}, THEME_POLL);
	return state;
}
