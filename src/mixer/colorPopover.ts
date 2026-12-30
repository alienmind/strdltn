// The track color picker of a strip: the palette as swatches (a pick writes `// @color <name>` above the part), Auto
// (the comment goes) and Save all (every part without one gets one). One at a time; a click outside or Escape closes it.
import type { MixerChain } from '../shared/chains.ts';
import { TRACK_PALETTE } from '../shared/colors.ts';
import { el } from '../ui/dom.ts';
import { closePopover, isOpen, openPopover, placeUnder } from '../ui/popover.ts';
import { post } from './dom.ts';

export class ColorPopover {
	private pop: HTMLElement | undefined;

	close(): void {
		if (isOpen(this.pop)) closePopover();
	}

	show(anchor: HTMLElement, chainIndex: number, chain: MixerChain): void {
		const pop = (this.pop = el('div', 'popover color-popover'));
		const grid = pop.appendChild(el('div', 'color-grid'));
		for (const swatch of TRACK_PALETTE) {
			const btn = grid.appendChild(el('button', `color-swatch${chain.color?.toLowerCase() === swatch.hex.toLowerCase() ? ' active' : ''}`));
			btn.style.background = swatch.hex;
			btn.title = `${swatch.name} (// @color ${swatch.name})`;
			btn.addEventListener('click', () => this.send({ type: 'setColor', chain: chainIndex, color: swatch.name }));
		}
		const actions = pop.appendChild(el('div', 'color-actions'));
		const clear = actions.appendChild(el('button', '', 'Auto'));
		clear.title = 'Remove // @color comment and use automatic color';
		clear.addEventListener('click', () => this.send({ type: 'setColor', chain: chainIndex, color: undefined }));
		const saveAll = actions.appendChild(el('button', '', 'Save all'));
		saveAll.title = 'Write // @color comments for all chains without one';
		saveAll.addEventListener('click', () => this.send({ type: 'assignColors' }));
		openPopover(pop);
		placeUnder(pop, anchor.getBoundingClientRect());
	}

	private send(message: Parameters<typeof post>[0]): void {
		post(message);
		this.close();
	}
}
