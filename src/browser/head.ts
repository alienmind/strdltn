// The top of the Browser: the search field with Back and Filter, and under it the place row, which says where the list
// is (All > Drums > Roland TR-909) or, in a search, how much there is of each kind.
import { describeSnapshot } from '../shared/history.ts';
import { kindsOf, noteOf, type PlaceFilter } from '../shared/places.ts';
import { el } from '../ui/dom.ts';
import { isTouch } from '../ui/touch.ts';
import { showMenuUnder } from '../ui/menu.ts';
import { closePopover } from '../ui/popover.ts';
import type { App } from './app.ts';
import { button } from './button.ts';
import { icon } from './icons.ts';
import { pageMenu } from './pageMenu.ts';

const TYPING_MS = 80;

export class Head {
	readonly root = el('div', 'head');
	private readonly bar = this.root.appendChild(el('div', 'searchbar'));
	private readonly back = this.bar.appendChild(button('back', 'Back', () => this.app.model.back()));
	private readonly box = this.bar.appendChild(el('div', 'search'));
	readonly field = this.box.appendChild(el('input'));
	private readonly clear = this.box.appendChild(button('close', 'Clear the search (Esc)', () => this.search('')));
	private readonly filter = this.bar.appendChild(button('filter', 'Filter by color, tag and where it comes from', () => this.hooks.toggleFilter(), 'icon-button filter-button'));
	private readonly placeRow = this.root.appendChild(el('div', 'place-row'));
	private readonly note = this.root.appendChild(el('div', 'note'));
	private typing: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly app: App,
		private readonly hooks: { toggleFilter(): void; saveSearch(): void },
	) {
		this.field.type = 'text';
		this.field.spellcheck = false;
		this.field.setAttribute('role', 'searchbox');
		this.field.addEventListener('input', () => {
			clearTimeout(this.typing);
			this.typing = setTimeout(() => this.search(this.field.value), TYPING_MS);
		});
		this.field.addEventListener('keydown', (event) => this.key(event));
		this.note.setAttribute('role', 'status');
	}

	focus(): void {
		this.field.focus();
		this.field.select();
	}

	private search(query: string): void {
		clearTimeout(this.typing);
		this.typing = undefined;
		this.field.value = query;
		this.app.model.search(query);
	}

	private key(event: KeyboardEvent): void {
		const { list, model } = this.app;
		// An open Filter is over the results, so Escape closes that one first.
		if (event.key === 'Escape' && this.field.value && this.filter.getAttribute('aria-expanded') !== 'true') {
			event.stopPropagation();
			return closePopover() ? undefined : this.search('');
		}
		if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
		event.preventDefault();
		this.search(this.field.value);
		if (event.key === 'ArrowDown') {
			list.root.focus();
			return list.move(0);
		}
		// On a screen keyboard, Enter puts the keyboard away: it must not write into the song.
		if (isTouch()) return this.field.blur();
		if (model.filter.query.trim()) list.enter(list.rows[0]);
	}

	draw(filterOpen: boolean): void {
		const { model } = this.app;
		const { filter, before, path, swap } = model;
		// What is being typed is not searched yet.
		if (!this.typing && this.field.value !== filter.query) this.field.value = filter.query;
		const place = path[path.length - 1];
		this.field.placeholder = path.length > 1 && place ? `Search in ${place.label}` : 'Search sounds, songs, code';
		this.field.setAttribute('aria-label', this.field.placeholder);
		this.field.title = 'Ctrl+F';
		this.box.classList.toggle('off', !!swap);
		this.clear.hidden = !filter.query;
		this.back.disabled = !before;
		this.back.title = before ? `Back to ${describeSnapshot(before)} (Alt+Left)` : 'Back (Alt+Left)';
		const picked = filter.chips.length + (filter.builtin === undefined ? 0 : 1) + (filter.color ? 1 : 0);
		this.filter.innerHTML = icon('filter') + (picked ? `<span>${picked}</span>` : '');
		this.filter.classList.toggle('on', picked > 0);
		this.filter.setAttribute('aria-expanded', String(filterOpen));
		this.placeRow.replaceChildren(...(swap ? this.swapParts() : filter.query.trim() ? this.kinds() : this.steps()), this.menuButton());
		this.placeRow.classList.toggle('swap', !!swap);
		this.note.textContent = swap ? '' : noteOf(model.found, filter.query);
		this.note.hidden = !this.note.textContent;
	}

	private menuButton(): HTMLElement {
		const more = button('more', 'More: listen on click, save this search, import a sample pack, gallery, repositories, manual', () => showMenuUnder(more.getBoundingClientRect(), pageMenu(this.app, this.hooks.saveSearch), 'end'), 'icon-button page-more');
		more.setAttribute('aria-haspopup', 'menu');
		return more;
	}

	/** The way here, each step a button back to it, and how much there is. */
	private steps(): HTMLElement[] {
		const { model } = this.app;
		const { path, filter, found, places } = model;
		const steps = el('nav', 'path');
		steps.setAttribute('aria-label', 'Where you are');
		path.forEach((step, index) => {
			const last = index === path.length - 1;
			const node = steps.appendChild(el('button', `step${last ? ' here' : ''}`, step.label));
			if (last) node.setAttribute('aria-current', 'location');
			node.addEventListener('click', () => model.go(step.to));
			if (!last) steps.appendChild(el('span', 'sep', '>')).setAttribute('aria-hidden', 'true');
		});
		const parts: HTMLElement[] = [steps];
		if (path.length > 1) parts.push(button('close', 'Out of here, to All', () => model.go({})));
		// In a place with places in it, each row has its own count.
		if (!places) parts.push(el('span', 'count', String(found.items.length)));
		if (filter.category === 'songs') parts.push(button('add', `New track${filter.group && filter.group !== '.' ? ` in ${filter.group}` : ''}, with a starter beat`, () => this.app.post({ type: 'newTrack', group: filter.group })));
		if (filter.category === 'samples' || filter.category === 'drums') parts.push(button('add', 'Import a sample pack from your computer...', () => this.app.importPack()));
		if (filter.category === 'webclap') parts.push(button('add', 'Add a WebCLAP plugin from a file or an address...', () => this.app.post({ type: 'addPlugin' })));
		return parts;
	}

	private kinds(): HTMLElement[] {
		const { model } = this.app;
		const row = el('div', 'kinds');
		row.setAttribute('role', 'group');
		row.setAttribute('aria-label', 'Kinds of results');
		for (const { label, count, active, to } of kindsOf(model.everywhere, model.found, model.filter, model.path)) {
			const kind = row.appendChild(el('button', `kind${active ? ' on' : ''}`, `${label} `));
			kind.append(el('span', 'count', String(count)));
			kind.setAttribute('aria-pressed', String(active));
			kind.addEventListener('click', () => this.narrow(to));
		}
		return [row];
	}

	/** Another kind of the same search. */
	private narrow(to: PlaceFilter): void {
		this.app.model.change({ group: undefined, whole: undefined, ...to });
	}

	private swapParts(): HTMLElement[] {
		const { model, post } = this.app;
		const { swap, found } = model;
		if (!swap) return [];
		const label = el('span', 'swap-badge', `Hot-swap: ${swap.label}`);
		label.title = swap.kind === 'bank' ? 'Up and Down put the next bank with the same sound in the song' : 'Up and Down put the next sound of the same kind in the song';
		const keep = el('button', 'chip', 'Keep (Enter)');
		keep.addEventListener('click', () => post({ type: 'hotSwapEnd', keep: true }));
		const revert = el('button', 'chip', 'Undo (Esc)');
		revert.addEventListener('click', () => post({ type: 'hotSwapEnd', keep: false }));
		return [label, el('span', 'count', String(found.items.length)), keep, revert];
	}
}
