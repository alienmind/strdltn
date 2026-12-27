// The bus of a stack group in the Faders view: the effects written after a `stack(...)`'s closing `)`, which every
// member goes through together (src/shared/songParts.ts, `stackBuses`). Shown in the group's own strip, the parent
// box around the members, as a group track of Live holds the effects of its bus. Also the number format of a fader.
import type { MixerSlider } from '../shared/chains.ts';
import type { BusCall } from '../shared/songParts.ts';
import { el } from '../ui/dom.ts';

/** The bus effects as a list of chips: the call's name and its arguments as written. */
export function busBox(calls: readonly BusCall[]): HTMLElement {
	const box = el('div', 'bus');
	box.title = "Bus: the calls after the stack's closing ). Every pattern of the stack goes through them together";
	box.appendChild(el('span', 'bus-title', 'Bus'));
	for (const call of calls) box.appendChild(el('span', 'bus-call', call.args ? `${call.name} ${call.args}` : call.name));
	return box;
}

/**
 * The number as it goes into the code: rounded to the step, so a drag writes `0.607` and
 * not `0.6070000000000001`. The step is the slider's own, or a thousandth of its range,
 * which is what upstream's slider uses.
 */
export function formatValue(value: number, slider: MixerSlider): string {
	const step = slider.step ?? (slider.max - slider.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)))) : 3;
	return String(Number(value.toFixed(decimals)));
}
