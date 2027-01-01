// The buttons of a melody clip that the piano roll and the keyboard share: how many bars, the grid, and the sound.
import { GRIDS } from '../shared/pianoroll.ts';
import { type ClipHost, toolButton } from './state.ts';
import { el } from '../ui/dom.ts';

export function barTools({ state, post }: Pick<ClipHost, 'state' | 'post'>): HTMLElement[] {
	const { model } = state;
	if (!model) return [];
	return [el('span', 'label', 'Bars'), ...model.lengths.map((length) => toolButton(String(length), `Show ${length} bar${length > 1 ? 's' : ''}`, length === model.cycles, () => post({ type: 'length', cycles: length })))];
}

export function snapTools(snap: number, set: (snap: number) => void): HTMLElement[] {
	return [el('span', 'label', 'Snap'), ...GRIDS.map((g) => toolButton(`1/${g}`, `New and moved notes snap to 1/${g} of a bar (Ctrl+1 finer, Ctrl+2 wider)`, g === snap, () => set(g)))];
}

/** Opens the list of sounds, which the host has. */
export function soundTool({ state, post }: Pick<ClipHost, 'state' | 'post'>): HTMLElement {
	const { name = 'triangle', fixed } = state.model?.sound ?? {};
	const button = toolButton(name, fixed ? `The sound cannot be picked here: ${fixed}` : `The sound of the part is ${name}. Click to pick another one`, false, () => post({ type: 'pickSound' }), !!fixed);
	button.classList.add('sound-pick');
	return button;
}
