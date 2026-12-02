// The scope card of the Rack: the part's wave form, live, in the track color. The engine sends it with the spectrum
// (src/shared/scope.ts cuts it to 128 points); stopped, the line lies flat.
import { cssContext, fitCanvas } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';
import { perf } from './perf.ts';

export class ScopeView {
	readonly root = el('div', 'scope-box');
	private readonly canvas = this.root.appendChild(el('canvas', 'scope-wave'));
	private readonly resize = new ResizeObserver(() => this.draw());
	private wave: number[] = [];
	/** Frames drawn, for the integration test. */
	frames = 0;

	constructor() {
		this.canvas.title = "The part's wave form while the song plays";
		this.resize.observe(this.canvas);
		requestAnimationFrame(() => this.draw());
	}

	dispose(): void {
		this.resize.disconnect();
	}

	setWave(wave: number[]): void {
		if (perf.has('no-scope')) return;
		this.wave = wave;
		if (wave.length) this.frames++;
		this.draw();
	}

	private draw(): void {
		if (!this.canvas.isConnected) return;
		const width = Math.max(1, this.canvas.clientWidth);
		const height = Math.max(1, this.canvas.clientHeight);
		fitCanvas(this.canvas, width, height);
		const g = cssContext(this.canvas);
		g.clearRect(0, 0, width, height);
		const style = getComputedStyle(this.canvas);
		const middle = height / 2;
		g.strokeStyle = style.getPropertyValue('--scope-axis').trim() || style.color;
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(0, Math.round(middle) + 0.5);
		g.lineTo(width, Math.round(middle) + 0.5);
		g.stroke();
		if (!this.wave.length) return;
		g.strokeStyle = style.color;
		g.lineWidth = 1.5;
		g.beginPath();
		const step = width / Math.max(1, this.wave.length - 1);
		this.wave.forEach((v, i) => {
			const y = middle - v * (middle - 2);
			if (i) g.lineTo(i * step, y);
			else g.moveTo(0, y);
		});
		g.stroke();
	}
}
