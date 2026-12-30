// The list of the Browser: places to walk into, or items with their variations. Only the rows in sight exist in the
// page: 2000 of them would make every key press slow. The rows' look is in rowView.ts.
import { colorsOf, opens } from '../shared/catalog.ts';
import type { CatalogItem } from '../shared/catalog.ts';
import { must } from '../shared/must.ts';
import { groupItems } from '../shared/search.ts';
import { el } from '../ui/dom.ts';
import { type App, type ItemRow, type Row, rowKey, variationOf } from './app.ts';
import { renamable } from './itemMenu.ts';
import { RenameBox } from './rename.ts';
import { drawRow } from './rowView.ts';

/** A sound with more variations than this shows the first ones. The rest still play with `name:n`. */
const MAX_VARIATIONS = 64;

export class List {
	readonly root = el('div', 'results');
	rows: Row[] = [];
	cursor = -1;
	private readonly spacer = this.root.appendChild(el('div', 'spacer'));
	private readonly selection = new Set<string>();
	private anchor = -1;
	private readonly open = new Set<string>();
	private readonly rename: RenameBox;

	constructor(
		private readonly app: App,
		private readonly hooks: {
			/** What an empty list says. */
			empty(): HTMLElement;
			/** Another row is picked. */
			picked(): void;
		},
	) {
		this.root.tabIndex = 0;
		this.root.setAttribute('role', 'listbox');
		this.root.setAttribute('aria-label', 'Sounds, songs and code');
		this.root.setAttribute('aria-multiselectable', 'true');
		this.rename = new RenameBox(this.root, (id, name) => app.post({ type: 'rename', id, name }));
		this.root.addEventListener('scroll', () => this.draw());
		new ResizeObserver(() => this.draw()).observe(this.root);
		this.root.addEventListener('keydown', (event) => this.key(event));
	}

	get row(): Row | undefined {
		return this.rows[this.cursor];
	}

	isSelected = (key: string): boolean => this.selection.has(key);
	isOpen = (item: CatalogItem): boolean => this.open.has(item.id);

	/** The model changed. `fresh`: another list, which starts at its top; a picked row stays picked while it is there. */
	build(fresh: boolean): void {
		const kept = this.row && rowKey(this.row);
		this.rows = this.rowsNow();
		const keys = new Set(this.rows.map(rowKey));
		for (const key of this.selection) if (!keys.has(key)) this.selection.delete(key);
		this.cursor = kept && this.selection.has(kept) ? this.rows.findIndex((row) => rowKey(row) === kept) : -1;
		this.anchor = this.cursor;
		if (fresh) {
			this.spacer.style.height = '0';
			this.root.scrollTop = 0;
		}
	}

	private rowsNow(): Row[] {
		const { places, found, filter, swap } = this.app.model;
		if (places) return places.map((place) => ({ type: 'place', place }));
		// A search has its own order, the best first, and a hot-swap the one its keys step through.
		const items = swap || filter.query.trim() ? found.items : groupItems(found.items, filter.category === 'all').flatMap((group) => group.items);
		return items.flatMap((item): Row[] => {
			const row: Row = { type: 'item', item };
			if (!item.count || !this.open.has(item.id)) return [row];
			return [row, ...Array.from({ length: Math.min(item.count, MAX_VARIATIONS) }, (_, index): Row => ({ type: 'variation', item, index }))];
		});
	}

	rowHeight(): number {
		return parseFloat(getComputedStyle(this.root).getPropertyValue('--row')) || 22;
	}

	draw(): void {
		const height = this.rowHeight();
		const { rows, root, spacer } = this;
		spacer.style.height = `${rows.length * height}px`;
		const first = Math.max(0, Math.floor(root.scrollTop / height) - 5);
		const last = Math.min(rows.length, Math.ceil((root.scrollTop + root.clientHeight) / height) + 6);
		spacer.replaceChildren(...(rows.length ? rows.slice(first, last).map((row, i) => this.rowNode(row, first + i, height)) : [this.hooks.empty()]));
		if (this.cursor >= first && this.cursor < last) root.setAttribute('aria-activedescendant', `row-${this.cursor}`);
		else root.removeAttribute('aria-activedescendant');
		this.placeRename();
	}

	private rowNode(row: Row, index: number, height: number): HTMLElement {
		const node = drawRow(this.app, row, {
			open: row.type === 'item' && this.isOpen(row.item),
			toggle: () => row.type === 'item' && this.toggle(row.item),
			menu: (at) => this.menu(index, at),
		});
		node.id = `row-${index}`;
		node.classList.toggle('selected', this.selection.has(rowKey(row)));
		node.classList.toggle('cursor', index === this.cursor);
		node.setAttribute('aria-selected', String(this.selection.has(rowKey(row))));
		node.setAttribute('aria-setsize', String(this.rows.length));
		node.setAttribute('aria-posinset', String(index + 1));
		node.style.top = `${index * height}px`;
		node.addEventListener('click', (event) => this.click(index, event));
		node.addEventListener('dblclick', () => this.enter(row, true));
		node.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.menu(index, event);
		});
		return node;
	}

	private menu(index: number, at: { clientX: number; clientY: number }): void {
		const row = this.rows[index];
		if (!row) return;
		if (!this.selection.has(rowKey(row))) this.select(index);
		this.app.menu(row, at);
	}

	/** Opens the menu of the row the cursor is on, for the pictures of the manual. */
	openMenuHere(): void {
		const box = this.root.getBoundingClientRect();
		if (this.cursor >= 0) this.menu(this.cursor, { clientX: box.left + 60, clientY: box.top + (this.cursor + 0.5) * this.rowHeight() - this.root.scrollTop });
	}

	// ---- what is picked

	select(index: number, how: { add?: boolean; range?: boolean } = {}): void {
		const key = rowKey(must(this.rows[index], 'the selected row'));
		if (how.range && this.anchor >= 0) {
			if (!how.add) this.selection.clear();
			for (const row of this.rows.slice(Math.min(this.anchor, index), Math.max(this.anchor, index) + 1)) this.selection.add(rowKey(row));
		} else {
			if (!how.add) this.selection.clear();
			if (how.add && this.selection.has(key)) this.selection.delete(key);
			else this.selection.add(key);
			this.anchor = index;
		}
		this.cursor = index;
		this.draw();
		this.hooks.picked();
	}

	/** The cursor on a row, in sight. */
	move(index: number, extend = false): void {
		if (!this.rows.length) return;
		const to = Math.max(0, Math.min(this.rows.length - 1, index));
		const height = this.rowHeight();
		this.select(to, { range: extend });
		// The player under the list may just have come up, so the room is measured after it.
		if (to * height < this.root.scrollTop) this.root.scrollTop = to * height;
		else if ((to + 1) * height > this.root.scrollTop + this.root.clientHeight) this.root.scrollTop = (to + 1) * height - this.root.clientHeight;
		this.draw();
	}

	moveTo(id: string): boolean {
		const index = this.rows.findIndex((row) => row.type === 'item' && row.item.id === id);
		if (index >= 0) this.move(index);
		return index >= 0;
	}

	unpick(): void {
		this.selection.clear();
		this.cursor = this.anchor = -1;
	}

	/** The picked items, each once. */
	items(): CatalogItem[] {
		const found = new Map<string, CatalogItem>();
		for (const row of this.rows) if (row.type !== 'place' && this.selection.has(rowKey(row))) found.set(row.item.id, row.item);
		return [...found.values()];
	}

	private toggle(item: CatalogItem): void {
		if (!this.open.delete(item.id)) this.open.add(item.id);
		this.build(false);
		this.draw();
	}

	// ---- mouse

	private click(index: number, event: MouseEvent): void {
		this.root.focus();
		const row = this.rows[index];
		if (!row) return;
		// The second click of a double click lands on what the first one opened.
		if (row.type === 'place') return event.detail > 1 ? undefined : this.app.model.go(row.place.to);
		const add = event.ctrlKey || event.metaKey;
		this.select(index, { add, range: event.shiftKey });
		if (this.app.model.swap) return this.app.post({ type: 'hotSwapPick', id: row.item.id });
		// A click plays a sound. It never types: that is Enter, a double click or Add.
		if (this.app.model.preview && !add && !event.shiftKey) this.app.sound.play(row);
	}

	/** Enter, or a double click: a place opens, a song opens, anything else goes into the song. A double click opens a snippet's file. */
	enter(row: Row | undefined, byMouse = false): void {
		const { model, post } = this.app;
		if (!row) return;
		if (row.type === 'place') return byMouse ? undefined : model.go(row.place.to);
		if (model.swap) return post({ type: 'hotSwapEnd', keep: true });
		if (opens(row.item) || (byMouse && row.item.kind === 'snippet')) return post({ type: 'open', id: row.item.id });
		post({ type: 'insert', id: row.item.id, index: variationOf(row) });
	}

	// ---- keys

	private key(event: KeyboardEvent): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const run = this.swapKey(event.key) ?? this.moveKey(event.key, event.shiftKey) ?? this.rowKeys(event.key, event.shiftKey);
		if (!run) return;
		event.preventDefault();
		event.stopPropagation();
		run();
	}

	/** While a hot-swap is locked, Up and Down put the next sound in the song and Enter keeps it. */
	private swapKey(key: string): (() => void) | undefined {
		const { model, post } = this.app;
		if (!model.swap) return undefined;
		if (key === 'ArrowDown' || key === 'ArrowUp') return () => post({ type: 'hotSwapStep', delta: key === 'ArrowDown' ? 1 : -1 });
		if (key === 'Enter') return () => post({ type: 'hotSwapEnd', keep: true });
		return key === 'Escape' ? () => post({ type: 'hotSwapEnd', keep: false }) : undefined;
	}

	private moveKey(key: string, extend: boolean): (() => void) | undefined {
		const page = Math.max(1, Math.floor(this.root.clientHeight / this.rowHeight()) - 1);
		const by = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page }[key];
		if (key === 'ArrowUp' && this.cursor <= 0) return () => this.app.focusSearch();
		if (by !== undefined) return () => this.step(this.cursor + by, extend);
		if (key === 'Home') return () => this.step(0, extend);
		return key === 'End' ? () => this.step(this.rows.length - 1, extend) : undefined;
	}

	/** A row reached with the keys is heard, as in Live. */
	private step(index: number, extend: boolean): void {
		this.move(index, extend);
		if (this.app.model.preview && !extend && this.row) this.app.sound.soon(this.row);
	}

	private rowKeys(key: string, shift: boolean): (() => void) | undefined {
		const { row } = this;
		const { sound, model } = this.app;
		switch (key) {
			case 'ArrowRight':
				return row && (() => this.into(row));
			case 'ArrowLeft':
				return () => this.outOf(row);
			case 'Enter':
				return row && (() => (shift ? sound.play(row) : this.enter(row)));
			case ' ':
				return row && (() => sound.toggle(row));
			case 'Escape':
				return () => (sound.key ? sound.stop() : this.app.focusSearch());
			case 'F2':
				return row?.type === 'item' && renamable(row.item) ? () => this.startRename(row.item.id) : undefined;
			default:
				return /^[0-7]$/.test(key) && !model.swap ? () => this.color(Number(key)) : undefined;
		}
	}

	private into(row: Row): void {
		if (row.type === 'place') return this.app.model.go(row.place.to);
		if (row.type === 'item' && row.item.count && !this.isOpen(row.item)) return this.toggle(row.item);
		this.app.sound.play(row);
	}

	private outOf(row: Row | undefined): void {
		if (row?.type === 'item' && this.isOpen(row.item)) return this.toggle(row.item);
		if (row?.type === 'variation') return void this.moveTo(row.item.id);
		this.app.model.out();
	}

	/** Keys 1 to 7 put a color on the picked rows, or take it off when all have it. 0 takes every color off. */
	private color(color: number): void {
		const targets = this.items();
		if (!targets.length) return;
		const on = color !== 0 && !targets.every((item) => colorsOf(item, this.app.model.user).includes(color));
		this.app.post({ type: 'color', ids: targets.map((item) => item.id), color, on });
	}

	// ---- the name typed over a row

	/** Starts at once, or when the row comes: a new track's items are on their way. */
	startRename(id: string): void {
		this.rename.want(id);
		if (this.moveTo(id)) this.placeRename();
	}

	private placeRename(): void {
		const id = this.rename.id;
		const index = id === undefined ? -1 : this.rows.findIndex((row) => row.type === 'item' && row.item.id === id);
		if (index >= 0) this.rename.place((this.rows[index] as ItemRow).item, index * this.rowHeight());
	}
}
