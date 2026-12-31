// The wave the LFO drawer opens with on a knob of the Rack. Without the parser: the devices page must not bundle acorn for
// it. The edit of the code is rackLfoEdits (edits.ts).
//
// To change the behavior, add a case to lfoKnob.test.ts first.
import type { Lfo } from '../lfoShape.ts';
import { readSignal } from './signal.ts';
import type { RackParam } from './types.ts';

const tidy = (n: number) => Number(n.toPrecision(3));

/**
 * A slow sine around the number the knob has: an octave each way on a frequency, else a quarter of the knob's range. For a
 * wave the drawer wrote, that wave. Undefined for what no wave can replace: a name, a pattern, a signal written by hand.
 */
export function lfoFor(param: Pick<RackParam, 'kind' | 'value' | 'def' | 'min' | 'max' | 'log' | 'text' | 'lfo'>): Lfo | undefined {
	if (param.kind === 'text') return undefined;
	if (param.kind === 'modulated') {
		const signal = param.lfo ? readSignal(param.text ?? '') : undefined;
		return signal && { shape: signal.shape, period: signal.period, min: signal.min, max: signal.max };
	}
	const value = param.value ?? param.def;
	const reach = (param.max - param.min) / 4;
	const [low, high] = param.log && value > 0 ? [value / 2, value * 2] : [value - reach, value + reach];
	return { shape: 'sine', period: 4, min: tidy(Math.max(param.min, low)), max: tidy(Math.min(param.max, high)) };
}
