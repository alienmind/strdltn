// The track color picker of a strip: the palette as swatches (a pick writes `// @color <name>` above the part), Auto
// (the comment goes) and Save all (every part without one gets one). One at a time; a click outside or Escape closes it.
import type { MixerChain } from '../shared/chains.ts';
import { TRACK_PALETTE } from '../shared/colors.ts';
import { el } from '../ui/dom.ts';
import { post } from './dom.ts';

export class ColorPopover {
	private open: HTMLElement | undefined;

	constructor(private readonly app: HTMLElement) {
		document.addEventListener('pointerdown', (event) => {
			if (this.open && !this.open.contains(event.target as Node)) this.close();
		});
		document.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') this.close();
		});
	}

	close(): void {
		this.open?.remove();
		this.open = undefined;
	}

	show(anchor: HTMLElement, chainIndex: number, chain: MixerChain): void {
		this.close();
		const pop = this.app.appendChild(el('div', 'color-popover'));
		this.open = pop;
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
		const rect = anchor.getBoundingClientRect();
		pop.style.left = `${Math.min(window.innerWidth - 180, Math.max(6, rect.left))}px`;
		pop.style.top = `${Math.min(window.innerHeight - 110, rect.bottom + 4)}px`;
	}

	private send(message: Parameters<typeof post>[0]): void {
		post(message);
		this.close();
	}
}
