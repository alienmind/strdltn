// The bus of a stack group in the Faders view: the effects written after a `stack(...)`'s closing `)`, which every
// member goes through together (src/shared/songParts.ts, `stackBuses`). One button in the group's own strip, so the
// faders keep their height; a click lists the effects. Also the number format of a fader.
import type { MixerSlider } from '../shared/chains.ts';
import type { BusCall } from '../shared/songParts.ts';
import { el } from '../ui/dom.ts';
import { openPopover, placeUnder } from '../ui/popover.ts';

export function busButton(calls: readonly BusCall[]): HTMLElement {
	const button = el('button', 'bus', `bus ${calls.length}`);
	const lines = calls.map((call) => `${call.name}(${call.args})`);
	button.title = `Effects on the whole stack, all its patterns go through them:\n${lines.join('\n')}`;
	button.addEventListener('click', () => {
		const pop = el('div', 'popover');
		pop.appendChild(el('div', 'pop-title', 'Effects on the whole stack'));
		for (const line of lines) pop.appendChild(el('code', 'bus-call', line));
		openPopover(pop);
		placeUnder(pop, button.getBoundingClientRect());
	});
	return button;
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
