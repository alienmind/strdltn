// Floating things of a page: a popover or a menu, placed inside the window, one at a time, closed by a click outside,
// Escape, the page losing focus or Back on a phone.
import { layerOpened } from './layer.ts';

/** Places `node` (position: fixed) at a point, moved left or up as far as needed to stay inside the window. */
export function placeAt(node: HTMLElement, x: number, y: number): void {
	const box = node.getBoundingClientRect();
	node.style.left = `${Math.max(4, Math.min(window.innerWidth - box.width - 6, x))}px`;
	node.style.top = `${Math.max(4, Math.min(window.innerHeight - box.height - 6, y))}px`;
}

export interface Anchor {
	left: number;
	bottom: number;
	top?: number;
	right?: number;
}

/**
 * Places `node` under an anchor (an element's box), or over it when there is no room below. `end` lines up the right
 * edges, for a button at the right of a toolbar.
 */
export function placeUnder(node: HTMLElement, anchor: Anchor, align: 'start' | 'end' = 'start'): void {
	const box = node.getBoundingClientRect();
	const wanted = align === 'end' && anchor.right !== undefined ? anchor.right - box.width : anchor.left;
	const left = Math.max(6, Math.min(window.innerWidth - box.width - 6, wanted));
	let top = anchor.bottom + 4;
	if (top + box.height > window.innerHeight - 6) top = Math.max(6, (anchor.top ?? anchor.bottom) - box.height - 4);
	node.style.left = `${left}px`;
	node.style.top = `${top}px`;
}

// A page shows one floating thing at a time, so the one that is open is kept here for the whole page.
let open: { node: HTMLElement; closed?: () => void; gone: () => void } | undefined;

/**
 * Shows `node` as the page's popover, closing the one that was open. `closed` runs when it goes, however it goes. `title`:
 * it fills the page, so the place line names it.
 */
export function openPopover(node: HTMLElement, closed?: () => void, title?: string): void {
	closePopover();
	if (!node.isConnected) document.body.appendChild(node);
	open = { node, ...(closed ? { closed } : {}), gone: layerOpened(closePopover, title === undefined ? {} : { title: () => title }) };
}

/** Closes the open one. False when there was none. */
export function closePopover(): boolean {
	const was = open;
	open = undefined;
	was?.gone();
	was?.node.remove();
	was?.closed?.();
	return !!was;
}

/** True while `node` is the open popover. */
export function isOpen(node: HTMLElement | undefined): boolean {
	return !!node && open?.node === node;
}

document.addEventListener('pointerdown', (event) => {
	if (open && !open.node.contains(event.target as Node)) closePopover();
});
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') closePopover();
});
window.addEventListener('blur', () => closePopover());
