// The pieces of a fader that need no state of the page: its range input, what shows its value (the lane of a gain fader,
// the fill and cap of a sub-control fader), and typing the value as a number.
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

/** Shows a value on its fader: the lit part of a gain fader's lane, or the fill bar and cap of a sub-control fader. */
export function showValue(input: HTMLInputElement, slider: MixerSlider, value: number): void {
	const span = slider.max - slider.min || 1;
	const share = Math.max(0, Math.min(1, (value - slider.min) / span));
	const well = input.closest('.sub-well');
	if (!well) {
		input.style.setProperty('--share', String(share));
		return;
	}
	const fill = well.querySelector<HTMLElement>('.sub-fill');
	const cap = well.querySelector<HTMLElement>('.sub-cap');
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

/**
 * A click on the value of a fader makes it a text field: Enter or leaving it moves the fader there, Escape does not. The
 * range input clamps the number to the slider's range and step. `typing` tells the page to leave the strip as it is.
 */
export function typeValue(out: HTMLOutputElement, range: HTMLInputElement, typing: (on: boolean) => void): void {
	const open = () => {
		// In the map modes a click on a fader maps it.
		if (out.closest('.midi-map, .mapping')) return;
		const field = el('input', 'value-field');
		field.value = out.textContent ?? '';
		field.setAttribute('aria-label', 'Value');
		let done = false;
		const close = (keep: boolean) => {
			if (done) return;
			done = true;
			const value = Number(field.value.trim().replace(',', '.'));
			field.replaceWith(out);
			if (keep && field.value.trim() && Number.isFinite(value)) {
				range.value = String(value);
				range.dispatchEvent(new Event('input'));
			}
			typing(false);
		};
		field.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') close(true);
			else if (event.key === 'Escape') close(false);
			event.stopPropagation();
		});
		field.addEventListener('blur', () => close(true));
		typing(true);
		out.replaceWith(field);
		field.focus();
		field.select();
	};
	out.tabIndex = 0;
	out.addEventListener('click', open);
	out.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		open();
	});
}
