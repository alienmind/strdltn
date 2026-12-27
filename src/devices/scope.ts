// The scope card of the Rack: the part's wave form, live, in the track color. The engine sends it with the spectrum
// (src/shared/scope.ts cuts it to 128 points); stopped, the line lies flat.
import { el } from '../ui/dom.ts';
import { area, beginPlot, faded, glowLine, gridAt, label } from '../ui/plot.ts';

export class ScopeView {
	readonly root = el('div', 'scope-box');
	private readonly canvas = this.root.appendChild(el('canvas', 'plot scope-wave'));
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
		this.wave = wave;
		if (wave.length) this.frames++;
		this.draw();
	}

	private draw(): void {
		if (!this.canvas.isConnected) return;
		const plot = beginPlot(this.canvas);
		const { width, height } = plot;
		const middle = height / 2;
		gridAt(plot, [0.25, 0.5, 0.75].map((q) => q * width), [middle / 2, middle * 1.5]);
		gridAt(plot, [], [middle], faded(plot.text, 0.5));
		if (!this.wave.length) return;
		const step = width / Math.max(1, this.wave.length - 1);
		const points = this.wave.map((v, i) => [i * step, middle - v * (middle - 4)] as const);
		area(plot, points, middle, plot.line, 0.35);
		glowLine(plot, points, plot.line, 1.5);
		const peak = this.wave.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
		if (peak > 0.001) label(plot, `${(20 * Math.log10(peak)).toFixed(1)} dB`, width - 5, 4, { align: 'right', bold: true, color: peak > 1 ? plot.mark : plot.text });
	}
}
