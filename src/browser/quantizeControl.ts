// The Quantization menu of Music Controls, Live's global launch quantization: where a scene or clip launch, a jump to a
// section and an evaluation of the song land. The value is the song's `// @quantize` header (src/shared/quantize.ts),
// 1 Bar when the song has none; a pick writes it into the song.
import type { ControlsState, FromControls } from '../shared/controls.ts';
import { DEFAULT_QUANTIZE, QUANTIZE_VALUES, quantizeLabel, readQuantize } from '../shared/quantize.ts';
import { el } from '../ui/dom.ts';

/** Builds the menu once and returns how to show a new state. */
export function createQuantizeControl(into: HTMLElement, post: (message: FromControls) => void): (state: ControlsState) => void {
	const box = into.appendChild(el('label', 'song-quantize'));
	box.appendChild(el('span', 'song-length-label', 'Quant'));
	const select = box.appendChild(el('select'));
	for (const value of QUANTIZE_VALUES) {
		const option = select.appendChild(el('option', undefined, quantizeLabel(value)));
		option.value = value;
	}
	select.addEventListener('change', () => {
		const value = readQuantize(select.value);
		if (value) post({ type: 'quantize', value });
	});
	return (state) => {
		const value = state.quantize ?? DEFAULT_QUANTIZE;
		select.value = value;
		select.disabled = !state.known;
		box.title =
			value === 'none'
				? 'Quantization: None. A launch and an edit of the playing song take effect at once. A pick writes // @quantize into the song'
				: `Quantization: ${quantizeLabel(value)}. A launch and an edit of the playing song wait for the next ${quantizeLabel(value)} boundary. A pick writes // @quantize into the song`;
	};
}
