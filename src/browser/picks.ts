// The buttons over the first screen and over Drums: the sounds added last, the usual kinds, the drum machines. One line
// each, which scrolls sideways, so the places stay in sight below.
import type { CatalogItem } from '../shared/catalog.ts';
import { KINDS, kitButtons, type PickButton, recentItems } from '../shared/picks.ts';
import { isNarrowed } from '../shared/places.ts';
import { drumName } from '../shared/tags.ts';
import { el } from '../ui/dom.ts';
import type { App } from './app.ts';

/** `bd Kick TR-909`: a sound of a drum machine by its part and its machine. */
const nameOf = ({ label, category, groupLabel }: CatalogItem): string =>
	category === 'drums' && groupLabel ? `${drumName(label) ?? label} ${groupLabel.replace(/^Roland /, '')}` : label;

export class Picks {
	readonly root = el('div', 'picks');

	constructor(
		private readonly app: App,
		private readonly recent: () => readonly string[],
	) {}

	draw(): void {
		const { filter, items, swap } = this.app.model;
		const first = filter.category === 'all';
		this.root.hidden = !!swap || !!filter.group || isNarrowed(filter) || !(first || filter.category === 'drums') || !items.length;
		if (this.root.hidden) return this.root.replaceChildren();
		const recent = recentItems(items, this.recent());
		const kinds = first ? this.line('Find', KINDS.map((one) => this.place(one))) : undefined;
		kinds?.classList.add('kinds');
		const lines = [
			first && this.line('Recent', recent.map((item) => ({ label: nameOf(item), run: () => this.pick(item) }))),
			kinds,
			this.line('Kits', kitButtons(items, recent).map((one) => this.place(one))),
		];
		this.root.replaceChildren(...lines.filter((line) => !!line));
	}

	private place({ label, to }: PickButton) {
		return { label, run: () => this.app.model.go(to) };
	}

	/** A sound used before: in its place, picked and heard, so Add is the next tap. */
	private pick(item: CatalogItem): void {
		const { model, list, sound } = this.app;
		model.go({ category: item.category, group: item.group });
		if (list.moveTo(item.id) && list.row && model.preview) sound.play(list.row);
	}

	private line(name: string, buttons: { label: string; run: () => void }[]): HTMLElement | undefined {
		if (!buttons.length) return undefined;
		const line = el('div', 'pick-line');
		line.setAttribute('role', 'group');
		line.setAttribute('aria-label', name);
		line.append(el('span', 'group-name', name));
		for (const { label, run } of buttons) line.appendChild(el('button', 'chip', label)).addEventListener('click', run);
		return line;
	}
}
