// The Filter of the Browser: the colors by name, where an item comes from, and the tags of what the list holds. The
// groups of tags that mean something in the place come first; the others are behind a button.
import { CATEGORIES, type CategoryId, COLOR_COUNT, colorsOf } from '../shared/catalog.ts';
import { chipGroups, filterItems } from '../shared/search.ts';
import { TAG_GROUPS } from '../shared/tags.ts';
import { el } from '../ui/dom.ts';
import { showMenu } from '../ui/menu.ts';
import type { App } from './app.ts';
import { button } from './button.ts';

/** Chips shown per group before "+ more". */
const CHIPS_SHOWN = 8;
/** The tag groups to show at once, by place; three of them where nothing is said. */
const FITS: Partial<Record<CategoryId, readonly string[]>> = {
	drums: ['Drums', 'Maker'],
	sounds: ['Sounds', 'Kind'],
	samples: ['Drums', 'Sounds'],
	snippets: ['Category', 'Tag', 'Uses'],
	songs: ['Category', 'Tag', 'Uses'],
	functions: ['Function'],
	fm1: ['Runtime', 'Maker', 'Repo'],
	all: ['Drums', 'Sounds', 'Maker'],
};

export class FilterPop {
	readonly root = el('div', 'filter-pop');
	/** The tags on offer, for the integration test. */
	shown = 0;
	private rest = false;

	constructor(
		private readonly app: App,
		private readonly hooks: { chipsOpen: Set<string>; keep(): void; close(): void; renameColor(color: number): void },
	) {
		this.root.hidden = true;
	}

	get isOpen(): boolean {
		return !this.root.hidden;
	}

	draw(): void {
		this.shown = 0;
		const { model } = this.app;
		const { filter } = model;
		const head = el('div', 'filter-head');
		head.append(el('span', 'filter-title', 'Filter'));
		const clear = head.appendChild(el('button', 'chip more', 'Clear'));
		clear.title = 'Take every filter off';
		clear.addEventListener('click', () => model.change({ chips: [], color: undefined, builtin: undefined, place: undefined }));
		head.append(button('close', 'Close (Esc)', () => this.hooks.close()));
		this.root.replaceChildren(head, this.colors(), this.origin(), ...this.tags());
		this.root.classList.toggle('narrowed', filter.chips.length > 0);
	}

	private group(name: string): HTMLElement {
		const line = el('div', 'chip-group');
		line.setAttribute('role', 'group');
		line.setAttribute('aria-label', name);
		line.append(el('span', 'group-name', name));
		return line;
	}

	private chip(line: HTMLElement, label: string, on: boolean, title: string, run: (event: MouseEvent) => void): HTMLElement {
		const chip = line.appendChild(el('button', `chip${on ? ' on' : ''}`, label));
		chip.setAttribute('aria-pressed', String(on));
		chip.title = title;
		chip.addEventListener('click', run);
		return chip;
	}

	private colors(): HTMLElement {
		const { model } = this.app;
		const { filter, items, user } = model;
		const line = this.group('Color');
		for (let color = 1; color <= COLOR_COUNT; color++) {
			const name = user.colorNames[color - 1] ?? '';
			const count = items.filter((item) => colorsOf(item, user).includes(color)).length;
			const chip = this.chip(line, `${name}${count ? ` ${count}` : ''}`, filter.color === color, `Key ${color} gives this color to the picked rows. Right click: another name`, () => model.change({ color: filter.color === color ? undefined : color }));
			chip.prepend(el('span', 'sq'));
			chip.style.setProperty('--dot', `var(--c${color})`);
			chip.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				showMenu(event.clientX, event.clientY, [{ label: `Rename "${name}"...`, run: () => this.hooks.renameColor(color) }]);
			});
		}
		return line;
	}

	private origin(): HTMLElement {
		const { model } = this.app;
		const { builtin } = model.filter;
		const line = this.group('From');
		const pick = (value: boolean) => () => model.change({ builtin: builtin === value ? undefined : value, place: undefined });
		this.chip(line, 'Built-in', builtin === true, 'What comes with Strudel', pick(true));
		this.chip(line, 'Mine', builtin === false, 'Your project and the packs it loads', pick(false));
		return line;
	}

	private tags(): HTMLElement[] {
		const { items, user, filter } = this.app.model;
		const pool = filterItems(items, { ...filter, chips: [] }, user);
		const groups = chipGroups(pool, user, TAG_GROUPS);
		const fits = FITS[filter.category];
		const first = groups.filter(({ group }, index) => (fits ? fits.includes(group) : index < 3));
		const others = groups.filter((group) => !first.includes(group));
		// A picked tag is never out of sight.
		const shown = this.rest ? groups : groups.filter((one) => first.includes(one) || one.chips.some(({ tag }) => filter.chips.includes(tag)));
		const lines = shown.map(({ group, chips }) => this.tagGroup(group, chips));
		if (!others.length) return lines;
		const more = el('button', 'chip more', this.rest ? 'Fewer tags' : `More tags: ${others.map(({ group }) => group).join(', ')}`);
		more.addEventListener('click', () => {
			this.rest = !this.rest;
			this.draw();
		});
		return [...lines, more];
	}

	private tagGroup(group: string, list: { tag: string; count: number }[]): HTMLElement {
		const { model } = this.app;
		const { chips } = model.filter;
		const { chipsOpen, keep } = this.hooks;
		const line = this.group(group);
		const open = chipsOpen.has(group);
		const visible = open ? list : list.filter(({ tag }, index) => index < CHIPS_SHOWN || chips.includes(tag));
		for (const { tag, count } of visible) this.chip(line, tag.slice(group.length + 1), chips.includes(tag), `${count} items. Ctrl+click picks several of a group`, (event) => model.toggleChip(tag, event.ctrlKey || event.metaKey));
		this.shown += visible.length;
		if (list.length > visible.length || open) {
			const more = line.appendChild(el('button', 'chip more', open ? 'less' : `+${list.length - visible.length}`));
			more.addEventListener('click', () => {
				if (!chipsOpen.delete(group)) chipsOpen.add(group);
				keep();
				this.draw();
			});
		}
		return line;
	}
}

/** The filters that are on, as pills under the place: a click takes one off. */
export function activeFilters({ model }: App): HTMLElement[] {
	const { filter, user } = model;
	const pill = (label: string, off: () => void) => {
		const node = el('button', 'chip on active-tag', `${label} \u00d7`);
		node.title = 'Take this filter off';
		node.addEventListener('click', off);
		return node;
	};
	const color = filter.color;
	// Without a search the path says the color.
	const byColor = color && filter.query.trim() ? [pill(user.colorNames[color - 1] ?? 'Color', () => model.change({ color: undefined }))] : [];
	const byOrigin = filter.builtin === undefined ? [] : [pill(filter.builtin ? 'Built-in' : 'Mine', () => model.change({ builtin: undefined }))];
	return [...byColor, ...byOrigin, ...filter.chips.map((tag) => pill(tag.replace('/', ': '), () => model.toggleChip(tag, true)))];
}

/** The word for an item's category. */
export const categoryLabel = (id: string): string => CATEGORIES.find((one) => one.id === id)?.label ?? id;
