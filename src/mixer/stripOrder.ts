// The order of the strips, which is the order of the parts in the song: a strip is dragged by its head, or moved from its
// menu, and the host moves the part's code (`moveChain` in src/shared/partMove.ts). A voice of a stack stays in its group.
import type { MenuEntry } from '../ui/menu.ts';
import { PlaceDrag } from '../ui/placeDrag.ts';
import { post } from './dom.ts';

const stripsIn = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.strip[data-chain]')];
const chainOf = (strip: HTMLElement): number => Number(strip.dataset.chain);

export function dragStrips(root: HTMLElement): void {
	const mark = (name: string, chain: number | undefined) => {
		for (const strip of stripsIn(root)) strip.classList.toggle(name, chainOf(strip) === chain);
	};
	new PlaceDrag<number>(root, {
		placeOf: (target) => {
			if (!(target instanceof Element)) return undefined;
			const strip = target.closest<HTMLElement>('.strip[data-chain]') ?? target.closest('.group')?.closest('.strips > .group')?.querySelector<HTMLElement>('.strip[data-chain]');
			return strip ? chainOf(strip) : undefined;
		},
		same: (one, other) => one === other,
		canDrag: (_, target) => target instanceof Element && !!target.closest('.strip[data-chain] > header') && !target.closest('button:not(.name)'),
		markDrop: (to, from) => {
			mark('drop-left', to !== undefined && to < from ? to : undefined);
			mark('drop-right', to !== undefined && to > from ? to : undefined);
		},
		markLifted: (chain) => mark('lifted', chain),
		drop: (chain, to) => post({ type: 'movePart', chain, before: to > chain ? to + 1 : to }),
	});
}

/** Past the strips beside it that are shown: one that is not in sight would make a move that nobody sees. */
export function orderEntries(root: HTMLElement, chain: number): MenuEntry[] {
	const shown = stripsIn(root).map(chainOf);
	const at = shown.indexOf(chain);
	const [left, right] = [shown[at - 1], shown[at + 1]];
	return [
		...(left === undefined ? [] : [{ label: 'Move left', run: () => post({ type: 'movePart', chain, before: left }) }]),
		...(right === undefined ? [] : [{ label: 'Move right', run: () => post({ type: 'movePart', chain, before: right + 1 }) }]),
	];
}
