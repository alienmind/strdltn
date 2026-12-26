// The editor's inline audio widgets (`._scope()`, `._tscope()`, `._fscope()`, `._spectrum()`) draw what the analysers of
// their own page hear. A silent webview (the song sounds in the engine page) hears nothing, so they would draw a flat
// line. Feeding them the page's analyser frames would cross three processes at 60 frames a second per widget, so a
// silent webview's widget says where the sound is instead. The full-page `.scope()` draws on the engine page's stage.
import { sound } from './sound';

const NOTE = 'audio in the engine page';
/** The audio-reading drawings of @strudel/webaudio (`scope` is `tscope`, assigned before this runs). */
const AUDIO_DRAWINGS = ['scope', 'tscope', 'fscope', 'spectrum'];

interface DrawingConfig {
	ctx?: CanvasRenderingContext2D;
	id?: unknown;
}

interface DrawingPattern {
	draw(callback: () => void, options: { id: unknown }): unknown;
}

type Drawing = (this: DrawingPattern, config?: DrawingConfig) => unknown;

/** When each widget's note was drawn: an evaluation sizes the canvas again, which clears it, so it is drawn again soon. */
const drawn = new WeakMap<HTMLCanvasElement | OffscreenCanvas, number>();
const REDRAW_MS = 500;

function drawNote(ctx: CanvasRenderingContext2D): void {
	const now = performance.now();
	if (now - (drawn.get(ctx.canvas) ?? -Infinity) < REDRAW_MS) return;
	drawn.set(ctx.canvas, now);
	writeNote(ctx, NOTE);
}

/** A widget's canvas, cleared, with one line of text in the editor's own description color. */
export function writeNote(ctx: CanvasRenderingContext2D, text: string): void {
	const { width, height } = ctx.canvas;
	ctx.clearRect(0, 0, width, height);
	const style = getComputedStyle(document.body);
	ctx.fillStyle = style.getPropertyValue('--vscode-descriptionForeground').trim() || style.color;
	// By the height of a scope, 60 px; a pitch wheel is square, and its text would not fit the width.
	const size = Math.min(height, 60 * window.devicePixelRatio);
	ctx.font = `${Math.max(10, Math.round(Math.min(size * 0.28, width / text.length * 1.6)))}px ${style.fontFamily}`;
	ctx.textBaseline = 'middle';
	ctx.fillText(text, Math.round(size * 0.2), height / 2);
}

/** Wraps the audio drawings of `prototype` once: a silent page's inline widget shows the note, every other call is upstream's. */
export function installSilentScopes(prototype: Record<string, unknown>): void {
	for (const name of AUDIO_DRAWINGS) {
		const upstream = prototype[name];
		if (typeof upstream !== 'function') continue;
		prototype[name] = function (this: DrawingPattern, config: DrawingConfig = {}) {
			const ctx = config.ctx;
			if (sound.here || !ctx) return (upstream as Drawing).call(this, config);
			return this.draw(() => drawNote(ctx), { id: config.id ?? 1 });
		};
	}
}
