// The mouse on the inline sliders of the Strudel editor (upstream's `.cm-slider` widgets).
type SliderInput = HTMLInputElement & { from?: number };

const sliderOf = (event: Event) => (event.target as Element | null)?.closest?.('.cm-slider');

/** `learn`: a double click on a slider; `from` is where its number starts, which upstream's input carries. */
export function sliderGestures(editor: HTMLElement, learn: (from: number) => void): void {
	editor.addEventListener('dblclick', (event) => {
		const from = sliderOf(event)?.querySelector<SliderInput>('input')?.from;
		if (from !== undefined) learn(from);
	});
	// A press inside selected text starts the browser's drag of that text, also when the press is on a slider: the
	// lines follow the mouse and the slider stays. The dragstart is on the text, so the press says where it began.
	let onSlider = false;
	editor.addEventListener('pointerdown', (event) => (onSlider = !!sliderOf(event)), true);
	editor.addEventListener(
		'dragstart',
		(event) => {
			if (!onSlider) return;
			event.preventDefault();
			event.stopPropagation();
		},
		true,
	);
}
