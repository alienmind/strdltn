// The name of a song or a snippet typed over its row. A field over the row and not in it: the rows are drawn again on
// every scroll, and the field would go with them. Enter or a click away renames, Escape gives up.
import type { CatalogItem } from '../shared/catalog.ts';
import { el } from '../ui/dom.ts';

export class RenameBox {
	/** The item whose name is typed, also while its row is not there yet. */
	id: string | undefined;
	private box: HTMLInputElement | undefined;

	constructor(
		private readonly list: HTMLElement,
		private readonly done: (id: string, name: string) => void,
	) {}

	want(id: string): void {
		this.box?.remove();
		this.box = undefined;
		this.id = id;
	}

	/** Keeps the field over its row, `top` in the list's content; makes it the first time. */
	place(item: CatalogItem, top: number): void {
		const fresh = !this.box;
		const box = (this.box ??= this.make(item));
		box.style.top = `${top}px`;
		if (!fresh) return;
		box.focus();
		box.select();
	}

	private make(item: CatalogItem): HTMLInputElement {
		const input = this.list.appendChild(el('input', 'rename-box'));
		input.type = 'text';
		input.spellcheck = false;
		input.setAttribute('aria-label', `New name of ${item.label}`);
		input.value = item.kind === 'snippet' ? (item.id.split('/').pop() ?? item.label).replace(/^snippet:/, '') : item.label;
		const finish = (keep: boolean) => {
			// Taking the field away blurs it, which ends here a second time.
			if (this.box !== input) return;
			this.box = this.id = undefined;
			const name = input.value.trim();
			input.remove();
			this.list.focus();
			if (keep && name && name !== item.label) this.done(item.id, name);
		};
		input.addEventListener('keydown', (event) => {
			event.stopPropagation();
			if (event.key === 'Enter') finish(true);
			else if (event.key === 'Escape') finish(false);
		});
		input.addEventListener('blur', () => finish(true));
		return input;
	}
}
