// A sample's waveform with handles a hand drags: begin and end (the part that plays) and, when asked, the loop's begin
// and end. The wheel zooms around the pointer, a playhead runs while the page says something plays. Used by the
// Library's Details pane (src/browser/waveform.ts) and the Rack's Sampler card (src/devices/components/begin.ts). The
// arithmetic is in src/shared/waveform.ts; every color comes from waveform.css.
import { moveMark, samplePeaks, viewFraction, viewPosition, type WaveMark, type WaveMarks, type WaveView, zoomAt } from '../shared/waveform.ts';
import { cssContext, fitCanvas } from './canvas.ts';
import { el } from './dom.ts';
import { holdTouch } from './touch.ts';
import './waveform.css';

export interface WaveformViewOptions {
	marks: WaveMarks;
	/** The marks that get a handle: begin and end, and the loop's when the sample loops. */
	handles: readonly WaveMark[];
	/** Handles that stand where the code says but do not move: a mark written as a pattern or a signal. */
	locked?: readonly WaveMark[];
	title?: string;
	/** A handle moved (`move`) or was let go (`end`), with every mark as it is now. */
	onMark?(which: WaveMark, marks: WaveMarks, phase: 'move' | 'end'): void;
	/** A handle was taken in the hand. */
	onGrab?(which: WaveMark): void;
	onClick?(): void;
	/** The view zoomed by the wheel. */
	onView?(view: WaveView): void;
	/** Where the sound is in the sample now (a fraction of it), or undefined when it does not play. */
	playhead?(): number | undefined;
}

const HANDLE_TITLES: Record<WaveMark, string> = {
	begin: 'Drag to set .begin()',
	end: 'Drag to set .end()',
	loopBegin: 'Drag to set .loopBegin()',
	loopEnd: 'Drag to set .loopEnd()',
};

/** The colors of the picture, from waveform.css on the root. */
function colors(root: HTMLElement): Record<'accent' | 'dim' | 'shade' | 'line' | 'playhead' | 'loop', string> {
	const style = getComputedStyle(root);
	const read = (name: string) => style.getPropertyValue(name).trim() || style.color;
	return { accent: read('--wf-accent'), dim: read('--wf-dim'), shade: read('--wf-shade'), line: read('--wf-line'), playhead: read('--wf-playhead'), loop: read('--wf-loop') };
}

export class WaveformView {
	readonly root: HTMLElement;
	private readonly canvas: HTMLCanvasElement;
	private readonly handles = new Map<WaveMark, HTMLElement>();
	private readonly options: WaveformViewOptions;
	private readonly resize: ResizeObserver;
	private data?: Float32Array;
	private current: WaveMarks;
	private zoom: WaveView = { zoom: 1, start: 0 };
	private raf = 0;
	private disposed = false;

	constructor(options: WaveformViewOptions) {
		this.options = options;
		this.current = { ...options.marks };
		this.root = el('div', 'waveform-wrap');
		this.canvas = this.root.appendChild(el('canvas', 'waveform'));
		if (options.title) this.canvas.title = options.title;
		for (const which of options.handles) {
			const side = which === 'begin' || which === 'loopBegin' ? 'left' : 'right';
			const handle = this.root.appendChild(el('div', `${which.startsWith('loop') ? 'loop-handle' : 'trim-handle'} ${side}`));
			handle.dataset.mark = which;
			const locked = options.locked?.includes(which);
			handle.title = locked ? `.${which}() is a pattern or a signal: edit it in the code` : HANDLE_TITLES[which];
			if (locked) handle.classList.add('locked');
			else this.drag(which, handle);
			this.handles.set(which, handle);
		}
		if (options.onClick) this.canvas.addEventListener('click', () => options.onClick?.());
		if (options.onView) this.root.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
		this.resize = new ResizeObserver(() => this.render());
		this.resize.observe(this.root);
	}

	get marks(): WaveMarks {
		return { ...this.current };
	}

	get view(): WaveView {
		return { ...this.zoom };
	}

	/** The sample's first channel, once decoded. Undefined: only the center line. */
	setSamples(data: Float32Array | undefined): void {
		this.data = data;
		this.root.classList.toggle('loaded', !!data);
		this.render();
	}

	setMarks(marks: WaveMarks): void {
		this.current = { ...marks };
		this.render();
	}

	/** Back to the whole sample. */
	resetView(): void {
		this.zoom = { zoom: 1, start: 0 };
		this.render();
	}

	/** Draws the playhead on every frame while `playhead` says the sound plays. */
	animate(): void {
		cancelAnimationFrame(this.raf);
		if (this.options.playhead?.() !== undefined) this.raf = requestAnimationFrame(() => this.render());
	}

	dispose(): void {
		this.disposed = true;
		cancelAnimationFrame(this.raf);
		this.resize.disconnect();
	}

	render(): void {
		if (this.disposed || !this.canvas.isConnected) return;
		this.placeHandles();
		const width = Math.max(1, this.canvas.clientWidth);
		const height = Math.max(1, this.canvas.clientHeight);
		fitCanvas(this.canvas, width, height);
		const g = cssContext(this.canvas);
		g.clearRect(0, 0, width, height);
		const c = colors(this.root);
		const mid = height / 2;
		g.fillStyle = c.line;
		g.fillRect(0, Math.round(mid), width, 1);
		if (!this.data) return;
		const x = (frac: number) => Math.max(0, Math.min(width, viewPosition(this.zoom, frac) * width));
		const { begin, end, loopBegin, loopEnd } = this.current;
		if (loopBegin !== undefined || loopEnd !== undefined) {
			g.fillStyle = c.loop;
			g.fillRect(x(loopBegin ?? 0), 0, x(loopEnd ?? 1) - x(loopBegin ?? 0), height);
		}
		g.fillStyle = c.shade;
		if (x(begin) > 0) g.fillRect(0, 0, x(begin), height);
		if (x(end) < width) g.fillRect(x(end), 0, width - x(end), height);
		const step = 3;
		const bins = Math.max(1, Math.floor(width / step));
		const peaks = samplePeaks(this.data, bins, this.zoom.start, this.zoom.start + 1 / this.zoom.zoom);
		for (let i = 0; i < bins; i++) {
			const frac = viewFraction(this.zoom, (i + 0.5) / bins);
			const amp = Math.max(1, (peaks[i] ?? 0) * (mid - 2));
			g.fillStyle = frac >= begin && frac <= end ? c.accent : c.dim;
			g.fillRect(i * step, mid - amp, 2, amp * 2);
		}
		this.drawPlayhead(g, width, height, c.playhead);
	}

	private drawPlayhead(g: CanvasRenderingContext2D, width: number, height: number, color: string): void {
		const at = this.options.playhead?.();
		if (at === undefined) return;
		const rel = viewPosition(this.zoom, at);
		if (rel >= 0 && rel <= 1) {
			g.fillStyle = color;
			g.fillRect(Math.round(rel * width), 0, 1.5, height);
		}
		this.raf = requestAnimationFrame(() => this.render());
	}

	private placeHandles(): void {
		for (const [which, handle] of this.handles) {
			const frac = this.current[which] ?? (which === 'loopEnd' || which === 'end' ? 1 : 0);
			const pct = viewPosition(this.zoom, frac) * 100;
			handle.style.left = `${pct}%`;
			handle.hidden = pct < -2 || pct > 102;
		}
	}

	private fractionAt(clientX: number): number {
		const rect = this.root.getBoundingClientRect();
		return viewFraction(this.zoom, (clientX - rect.left) / Math.max(1, rect.width));
	}

	private drag(which: WaveMark, handle: HTMLElement): void {
		holdTouch(handle, () => true);
		handle.addEventListener('pointerdown', (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			event.stopPropagation();
			handle.setPointerCapture(event.pointerId);
			handle.classList.add('dragging');
			this.options.onGrab?.(which);
			const move = (e: PointerEvent) => {
				this.current = moveMark(this.current, which, this.fractionAt(e.clientX));
				this.options.onMark?.(which, this.marks, 'move');
				this.render();
			};
			const end = () => {
				handle.classList.remove('dragging');
				handle.removeEventListener('pointermove', move);
				handle.removeEventListener('pointerup', end);
				handle.removeEventListener('pointercancel', end);
				this.options.onMark?.(which, this.marks, 'end');
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', end);
			handle.addEventListener('pointercancel', end);
		});
	}

	private wheel(event: WheelEvent): void {
		event.preventDefault();
		this.zoom = zoomAt(this.zoom, this.fractionAt(event.clientX), event.deltaY < 0);
		this.options.onView?.(this.view);
		this.render();
	}
}
