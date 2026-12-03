// A knob whose argument is a signal (`sine.range(300, 3000)`, `perlin`, `saw.slow(4).range(...)`): instead of a dimmed
// `~ modulated`, the signal's range is a band on the knob's arc and a dot runs on it at the signal's value, with the
// signal's name under the knob. The knob still does not turn: the signal is edited in the code. Generic cards call
// this for each modulated knob (generic.ts).
//
// The page has no clock of the song, so the dot runs at Strudel's default 0.5 cycles a second while the song plays:
// its speed and phase are a picture of the signal, not the song's.
import type { KnobRange } from '../../shared/knobMath.ts';
import { toNorm } from '../../shared/knobMath.ts';
import { readSignal, signalAt, signalBounds, signalName } from '../../shared/rack/signal.ts';
import type { RackParam } from '../../shared/rack/types.ts';
import { svgEl } from '../../ui/dom.ts';
import { Sight } from '../../ui/sight.ts';
import { type Knob, knobArc, knobPoint } from '../../ui/knob.ts';

const CPS = 0.5;
/** Steps a second at most: the dot runs half a cycle a second, and 20 steps look smooth at a third of the cost of 60. */
const FRAME_MS = 1000 / 20;

/**
 * The running dots of one drawing of a Rack, on one loop, which runs only while one of them can be seen: a knob scrolled
 * away, in a folded card or on a hidden page costs nothing. The drawing disposes of it when it goes.
 */
export class SignalDots {
	private readonly dots = new Map<Element, (cycle: number) => void>();
	private readonly sight = new Sight(() => this.schedule());
	private waiting = false;
	private readonly onVisibility = () => this.schedule();

	constructor() {
		document.addEventListener('visibilitychange', this.onVisibility);
	}

	add(knob: Element, place: (cycle: number) => void): void {
		this.dots.set(knob, place);
		this.sight.watch(knob);
	}

	dispose(): void {
		this.dots.clear();
		this.sight.disconnect();
		document.removeEventListener('visibilitychange', this.onVisibility);
	}

	private schedule(): void {
		if (this.waiting || document.hidden || !this.sight.any()) return;
		this.waiting = true;
		// The pause keeps the rate down; the animation frame puts the step on a paint.
		setTimeout(() => requestAnimationFrame(() => this.tick()), FRAME_MS);
	}

	private tick(): void {
		this.waiting = false;
		const cycle = (performance.now() / 1000) * CPS;
		for (const [knob, place] of this.dots) if (this.sight.has(knob)) place(cycle);
		this.schedule();
	}
}

/**
 * Draws the signal of `param` on `knob`, when its text is a signal readSignal knows. Returns true when it did. The dot
 * runs on `dots` while the song plays; without it, it rests at the signal's start.
 */
export function signalKnob(knob: Knob, param: RackParam, dots: SignalDots | undefined): boolean {
	const signal = param.kind === 'modulated' ? readSignal(param.text ?? '') : undefined;
	const svg = knob.root.querySelector('svg');
	if (!signal || !svg) return false;
	const [lo, hi] = signalBounds(signal);
	const range: KnobRange = { min: Math.min(param.min, lo), max: Math.max(param.max, hi), ...(param.log && lo > 0 ? { log: true } : {}) };
	const norm = (v: number) => toNorm(range, v);
	knob.root.classList.add('signal');
	svg.appendChild(svgEl('path', { d: knobArc(norm(lo), norm(hi)), class: 'knob-lfo-band' }));
	const dot = svg.appendChild(svgEl('circle', { r: 2.6, class: 'knob-lfo-dot' }));
	const out = knob.root.querySelector('.pvalue');
	if (out) out.textContent = signalName(signal);
	knob.root.title = `.${param.call ?? param.name}() follows ${param.text}: from ${Number(lo.toPrecision(4))} to ${Number(hi.toPrecision(4))}. The dot is the signal now. Edit it in the code`;
	const place = (cycle: number) => {
		const [x, y] = knobPoint(norm(signalAt(signal, cycle)));
		dot.setAttribute('cx', x.toFixed(2));
		dot.setAttribute('cy', y.toFixed(2));
	};
	place(0);
	dots?.add(knob.root, place);
	return true;
}
