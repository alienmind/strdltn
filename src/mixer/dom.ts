// What every module of the Faders view's page shares: the VS Code API (it can be acquired
// once per page only), the message to the host, and a short way to make an element.
import type { FromMixer } from '../shared/mixer.ts';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void; getState(): unknown; setState(state: unknown): void };
export const vscode = acquireVsCodeApi();
export const post = (message: FromMixer) => vscode.postMessage(message);

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

/**
 * A small context menu at the pointer, as the Devices view's knob menu: items with a label
 * and an action. It closes on a pick, a click outside or Escape.
 */
let openMenu: HTMLElement | undefined;
export function closeMenu(): void {
	openMenu?.remove();
	openMenu = undefined;
}
export function showMenu(x: number, y: number, items: { label: string; run: () => void; disabled?: boolean }[]): void {
	closeMenu();
	const menu = document.body.appendChild(el('div', 'menu'));
	openMenu = menu;
	for (const item of items) {
		const button = menu.appendChild(el('button', 'menu-item', item.label));
		button.disabled = !!item.disabled;
		button.addEventListener('click', () => {
			closeMenu();
			item.run();
		});
	}
	const box = menu.getBoundingClientRect();
	menu.style.left = `${Math.max(4, Math.min(window.innerWidth - box.width - 4, x))}px`;
	menu.style.top = `${Math.max(4, Math.min(window.innerHeight - box.height - 4, y))}px`;
}
document.addEventListener('pointerdown', (event) => {
	if (openMenu && !openMenu.contains(event.target as Node)) closeMenu();
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && closeMenu());

/** Places a popover under an anchor, kept inside the window. */
export function place(pop: HTMLElement, anchor: { left: number; bottom: number; top?: number }): void {
	const box = pop.getBoundingClientRect();
	const left = Math.max(6, Math.min(window.innerWidth - box.width - 6, anchor.left));
	let top = anchor.bottom + 4;
	if (top + box.height > window.innerHeight - 6) top = Math.max(6, (anchor.top ?? anchor.bottom) - box.height - 4);
	pop.style.left = `${left}px`;
	pop.style.top = `${top}px`;
}
