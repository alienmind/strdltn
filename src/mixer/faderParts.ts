// The pieces of a fader that need no state of the page: its range input, the fill and cap of a sub-control fader, and
// the blank rows that line a meter alone up with the faders beside it.
import type { MixerSlider } from '../shared/chains.ts';
import { el } from '../ui/dom.ts';

export function faderInput(slider: MixerSlider): HTMLInputElement {
	const input = el('input');
	input.type = 'range';
	input.min = String(slider.min);
	input.max = String(slider.max);
	input.step = String(slider.step ?? (slider.max - slider.min) / 1000);
	input.value = String(slider.value);
	input.dataset.slider = String(slider.index);
	return input;
}

/** Updates the custom recessed sub-control fader fill bar and cap thumb position. */
export function updateSubFaderVisual(input: HTMLInputElement, slider: MixerSlider, value: number): void {
	const well = input.closest('.sub-well');
	if (!well) return;
	const fill = well.querySelector<HTMLElement>('.sub-fill');
	const cap = well.querySelector<HTMLElement>('.sub-cap');
	const span = slider.max - slider.min || 1;
	const share = Math.max(0, Math.min(1, (value - slider.min) / span));
	const bipolar = slider.label.toLowerCase() === 'pan' || (slider.min < 0 && slider.max > 0);
	if (fill) {
		if (bipolar) {
			const mid = slider.min < 0 && slider.max > 0 ? (0 - slider.min) / span : 0.5;
			const lo = Math.min(share, mid);
			const hi = Math.max(share, mid);
			fill.style.bottom = `${lo * 100}%`;
			fill.style.height = `${Math.max(1, (hi - lo) * 100)}%`;
		} else {
			fill.style.bottom = '0%';
			fill.style.height = `${share * 100}%`;
		}
	}
	if (cap) {
		cap.style.top = `calc(5px + (100% - 10px) * ${1 - share})`;
	}
}

/** The rows under the track of a fader that has no slider (a meter alone), so it lines up with the others. */
export function blankRows(box: HTMLElement): void {
	for (const name of ['label', 'detail', 'value']) box.appendChild(el('span', `${name} blank`));
	box.appendChild(el('span', 'knob blank'));
}
