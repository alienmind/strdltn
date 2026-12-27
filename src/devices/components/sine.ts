// A knob whose argument is a signal (`sine.range(300, 3000)`, `perlin`, `saw.slow(4).range(...)`): instead of a dimmed
// `~ modulated`, the signal's range is a band on the knob's arc and a dot runs on it at the signal's value, with the
// signal's name under the knob. The knob still does not turn: the signal is edited in the code. Generic cards call
// this for each modulated knob (generic.ts).
//
// The dot runs with the song while it plays (motion.ts).
import type { KnobRange } from '../../shared/knobMath.ts';
import { toNorm } from '../../shared/knobMath.ts';
import { readSignal, signalAt, signalBounds, signalName } from '../../shared/rack/signal.ts';
import type { RackParam } from '../../shared/rack/types.ts';
import { svgEl } from '../../ui/dom.ts';
import { type Knob, knobArc, knobPoint } from '../../ui/knob.ts';
import type { Motion } from './motion.ts';

/**
 * Draws the signal of `param` on `knob`, when its text is a signal readSignal knows. Returns true when it did. The dot
 * runs on `motion` while the song plays; before, it rests at the signal's start. `moved` gets each value, so the picture
 * of the card goes with the dot.
 */
export function signalKnob(knob: Knob, param: RackParam, motion: Motion, moved: (value: number) => void): boolean {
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
		const value = signalAt(signal, cycle);
		const [x, y] = knobPoint(norm(value));
		dot.setAttribute('cx', x.toFixed(2));
		dot.setAttribute('cy', y.toFixed(2));
		moved(value);
	};
	place(0);
	motion.add(knob.root, place);
	return true;
}
