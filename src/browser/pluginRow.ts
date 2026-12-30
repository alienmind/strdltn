// What a WebCLAP plugin's row offers: as buttons on the row, as chips in the details and in its menu.
import type { FromBrowser } from '../shared/browser.ts';
import type { CatalogItem } from '../shared/catalog.ts';
import { el } from '../ui/dom.ts';
import { button } from './button.ts';

interface Choice {
	icon: string;
	label: string;
	title: string;
	message: FromBrowser;
}

function choices(item: CatalogItem): Choice[] {
	if (item.available) return [{ icon: 'install', label: 'Install', title: 'Install it on this computer (double click)', message: { type: 'install', id: item.id } }];
	return [
		{ icon: 'open', label: 'Open', title: 'Put it on the master of this song and open its window (double click)', message: { type: 'insert', id: item.id } },
		{ icon: 'close', label: 'Uninstall', title: 'Take it off this computer', message: { type: 'uninstall', id: item.id } },
	];
}

type Post = (message: FromBrowser) => void;

export function pluginButtons(actions: HTMLElement, item: CatalogItem, post: Post): void {
	for (const { icon, title, message } of choices(item)) actions.appendChild(button(icon, title, () => post(message)));
}

export function pluginChips(box: HTMLElement, item: CatalogItem, post: Post): void {
	for (const { label, title, message } of choices(item)) {
		const chip = box.appendChild(el('button', 'chip more', label));
		chip.title = title;
		chip.addEventListener('click', () => post(message));
	}
}

export const pluginMenu = (item: CatalogItem, post: Post): { label: string; run: () => void }[] => choices(item).map(({ label, message }) => ({ label, run: () => post(message) }));
