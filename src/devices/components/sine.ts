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
import { perf } from '../perf.ts';
import { type Knob, knobArc, knobPoint } from '../../ui/knob.ts';

const CPS = 0.5;

/** The dots that run, each until its knob leaves the page; one animation frame loop for all of them. */
const running = new Set<(cycle: number) => boolean>();

function tick(): void {
	const cycle = (performance.now() / 1000) * CPS;
	for (const step of running) if (!step(cycle)) running.delete(step);
	if (running.size) requestAnimationFrame(tick);
}

function run(step: (cycle: number) => boolean): void {
	running.add(step);
	if (running.size === 1) requestAnimationFrame(tick);
}

/** Draws the signal of `param` on `knob`, when its text is a signal readSignal knows. Returns true when it did. */
export function signalKnob(knob: Knob, param: RackParam, playing: boolean): boolean {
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
	// A knob is made before its card is in the page: it stops once it was in the page and left it.
	let shown = false;
	const made = performance.now();
	if (playing && !perf.has('no-sine'))
		run((cycle) => {
			shown ||= knob.root.isConnected;
			if (!knob.root.isConnected && (shown || performance.now() - made > 2000)) return false;
			place(cycle);
			return true;
		});
	return true;
}
