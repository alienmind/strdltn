// The context menu of the views: a list of actions at the pointer or under a button, as the page's
// one popover (src/ui/popover.ts), so it closes the same way.
import { el } from './dom.ts';
import { type Anchor, closePopover, isOpen, openPopover, placeAt, placeUnder } from './popover.ts';
import './menu.css';

export type MenuEntry = { label: string; run: () => void; disabled?: boolean; checked?: boolean } | { heading: string } | { node: HTMLElement } | 'separator';

let menuShown: HTMLElement | undefined;

function build(entries: readonly MenuEntry[], className: string): HTMLElement {
	const menu = el('div', `menu${className ? ` ${className}` : ''}`);
	for (const entry of entries) {
		if (entry === 'separator') menu.appendChild(el('div', 'menu-sep'));
		else if ('heading' in entry) menu.appendChild(el('div', 'menu-head', entry.heading));
		else if ('node' in entry) menu.appendChild(entry.node);
		else {
			const button = menu.appendChild(el('button', 'menu-item', entry.label));
			if (entry.checked !== undefined) {
				button.setAttribute('role', 'menuitemcheckbox');
				button.setAttribute('aria-checked', String(entry.checked));
			}
			button.disabled = !!entry.disabled;
			// The focus stays in the view: gone with the menu, the next key would go to nobody, or on the web to the browser.
			button.addEventListener('mousedown', (event) => event.preventDefault());
			button.addEventListener('click', () => {
				closePopover();
				entry.run();
			});
		}
	}
	return menu;
}

/** A menu at a point, usually the pointer of a right click. */
export function showMenu(x: number, y: number, entries: readonly MenuEntry[], className = ''): HTMLElement {
	const menu = (menuShown = build(entries, className));
	openPopover(menu);
	placeAt(menu, x, y);
	return menu;
}

/** A menu under a button. */
export function showMenuUnder(anchor: Anchor, entries: readonly MenuEntry[], align: 'start' | 'end' = 'start', className = ''): HTMLElement {
	const menu = (menuShown = build(entries, className));
	openPopover(menu);
	placeUnder(menu, anchor, align);
	return menu;
}

/** Closes the open menu. Another popover stays: a window that draws in the song outlives the redraw it causes. */
export function closeMenu(): void {
	if (isOpen(menuShown)) closePopover();
}
