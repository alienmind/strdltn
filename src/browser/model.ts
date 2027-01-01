// What the Browser's page shows, and what the user did to it: the items, the filter, what it found, the way back. No DOM.
import type { BrowserFilterState, FromBrowser, HotSwapState } from '../shared/browser.ts';
import { type CatalogItem, emptyUserIndex, parentOf, type UserIndex } from '../shared/catalog.ts';
import { BrowserHistory, type BrowserHistoryState, type BrowserSnapshot } from '../shared/history.ts';
import { pathOf, type PlaceFilter, placeFilter, type PlaceRow, placesIn, searchEverywhere, type Step } from '../shared/places.ts';
import { type Found, searchItems } from '../shared/search.ts';

/** What the page keeps across a reload. */
export interface Saved {
	tree?: string[];
	chipsOpen?: string[];
	history?: BrowserHistoryState;
	/** The share of the tree's column in a wide Browser. */
	splitRatio?: number;
	/** The details under the list are open. */
	details?: boolean;
	/** The ids of the sounds added last, the newest first. */
	recent?: string[];
}

export interface ModelHooks {
	post(message: FromBrowser): void;
	/** Something changed. `fresh`: the list is another one, so it starts at its top. */
	changed(fresh: boolean): void;
}

/** Typing one word is one stop in the history. */
const ONE_SEARCH_MS = 1200;

export class Model {
	items: CatalogItem[] = [];
	user: UserIndex = emptyUserIndex();
	preview = true;
	flashEnabled = false;
	/** The files live in the page, with no folder of the computer to show. */
	downloads = false;
	nativeRunning = new Set<string>();
	/** Sounds can be kept for a time without a network. */
	keeps = false;
	filter: BrowserFilterState = placeFilter({});
	/** A sound hot-swap is locked: the list is its sounds, and the keys step through it. Set by the host. */
	swap: HotSwapState | undefined;
	/** The tree beside the list shows: the list itself then holds no places. */
	wide = false;
	found: Found = { items: [] };
	everywhere: Found = { items: [] };
	places: PlaceRow[] | undefined;
	path: Step[] = [];
	readonly tree: Set<string>;
	private readonly history: BrowserHistory;
	private ready = false;
	private lastSearchAt = 0;

	constructor(
		saved: Saved,
		private readonly hooks: ModelHooks,
	) {
		this.tree = new Set(saved.tree ?? []);
		this.history = new BrowserHistory(saved.history);
	}

	get historyState(): BrowserHistoryState {
		return this.history.toState();
	}

	start(message: { items: CatalogItem[]; user: UserIndex; preview: boolean; filter: BrowserFilterState; flashEnabled?: boolean; downloads?: boolean }): void {
		this.items = message.items;
		this.user = message.user;
		this.preview = message.preview;
		this.flashEnabled = !!message.flashEnabled;
		this.downloads = !!message.downloads;
		this.filter = message.filter;
		this.ready = true;
		this.history.seed(this.snapshot());
		this.hooks.changed(true);
	}

	/** Works out the results again: the items, the filter or the width changed. */
	refresh(): void {
		const { items, user, filter, swap } = this;
		this.path = pathOf(filter, items, user);
		this.places = this.wide || swap ? undefined : placesIn(items, user, filter);
		this.found = swap ? { items: swap.ids.flatMap((id) => items.find((item) => item.id === id) ?? []) } : searchItems(items, filter, user);
		this.everywhere = filter.query.trim() && !swap && (filter.category !== 'all' || filter.group) ? searchEverywhere(items, filter, user) : this.found;
	}

	/** A change of the filter in this page. The host keeps it across reloads. */
	change(change: PlaceFilter, options?: { replace?: boolean }): void {
		// Another pick while a hot-swap is locked: the sound stays what it is now, as Enter would keep it.
		if (this.swap) this.hooks.post({ type: 'hotSwapEnd', keep: true });
		this.filter = { ...this.filter, ...change };
		if (!options?.replace) this.lastSearchAt = change.query ? Date.now() : 0;
		this.push(options);
		this.hooks.post({ type: 'filter', filter: this.filter });
		this.hooks.changed(true);
	}

	/** Goes to a place: what was searched or filtered before does not hold there. */
	go(to: PlaceFilter): void {
		this.unfold(to);
		this.change({ ...placeFilter(to), group: to.group, whole: to.whole, place: to.place, builtin: to.builtin, color: to.color });
	}

	search(query: string): void {
		if (query === this.filter.query) return;
		const now = Date.now();
		const replace = !!this.filter.query.trim() && !!query.trim() && now - this.lastSearchAt < ONE_SEARCH_MS;
		this.change({ query }, { replace });
		this.lastSearchAt = query.trim() ? now : 0;
	}

	/** One place up. False at the top, and in a search, which has no place above it. */
	out(): boolean {
		const up = this.path[this.path.length - 2];
		if (!up || this.filter.query.trim()) return false;
		this.go(this.filter.whole ? { category: this.filter.category } : up.to);
		return true;
	}

	/** A click picks one tag of its group; `add` puts it beside the ones of its group, as Ctrl+click does in Live. */
	toggleChip(tag: string, add: boolean): void {
		const { chips } = this.filter;
		const group = tag.slice(0, tag.indexOf('/') + 1);
		if (chips.includes(tag)) return this.change({ chips: chips.filter((chip) => chip !== tag) });
		this.change({ chips: [...(add ? chips : chips.filter((chip) => !chip.startsWith(group))), tag] });
	}

	/** The host set the filter, by a command. */
	setFromHost(filter: BrowserFilterState): void {
		this.filter = filter;
		this.unfold(filter);
		this.push();
		this.hooks.changed(true);
	}

	toggleTree(id: string): void {
		if (!this.tree.delete(id)) this.tree.add(id);
		this.push();
		this.hooks.changed(false);
	}

	get before(): BrowserSnapshot | undefined {
		return this.history.peekBack();
	}

	/** How many places are behind this one. */
	get depth(): number {
		return this.history.depth;
	}

	back(): void {
		this.restore(this.history.back());
	}

	forward(): void {
		this.restore(this.history.forward());
	}

	private restore(stop: BrowserSnapshot | undefined): void {
		if (!stop) return;
		this.lastSearchAt = 0;
		this.filter = { ...stop.filter, chips: [...stop.filter.chips] };
		this.tree.clear();
		for (const id of stop.tree) this.tree.add(id);
		this.hooks.post({ type: 'filter', filter: this.filter });
		this.hooks.changed(true);
	}

	/** The tree opens down to a place, as a click on it would. */
	private unfold({ category }: PlaceFilter): void {
		if (!category || category === 'all') return;
		const parent = parentOf(category);
		if (parent) this.tree.add(parent);
		this.tree.add(category);
	}

	private push(options?: { replace?: boolean }): void {
		if (this.ready) this.history.push(this.snapshot(), options);
	}

	private snapshot(): BrowserSnapshot {
		return { filter: { ...this.filter, chips: [...this.filter.chips] }, tree: [...this.tree] };
	}
}
