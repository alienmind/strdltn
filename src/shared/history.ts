// Navigation history for the Browser view: Back and Forward across places, searches, filters and tree expansion. Pure state machine with no DOM, so unit tests cover it directly.
import { CATEGORIES } from './catalog.ts';
import type { BrowserFilterState } from './browser.ts';
import { must } from './must.ts';

/** One stop in the Browser's history: everything needed to put the view back as it was. */
export interface BrowserSnapshot {
	filter: BrowserFilterState;
	/** Categories unfolded in the tree of a wide Browser, sorted. */
	tree: string[];
}

/** Serializable form kept in webview state across reloads. */
export interface BrowserHistoryState {
	entries: BrowserSnapshot[];
	index: number;
}

const DEFAULT_LIMIT = 50;

/** Deep copy in a normalized form so callers cannot mutate kept entries and comparisons are exact. */
export function cloneSnapshot(snapshot: BrowserSnapshot): BrowserSnapshot {
	const filter: BrowserFilterState = {
		category: snapshot.filter.category,
		query: snapshot.filter.query,
		chips: [...snapshot.filter.chips],
	};
	if (snapshot.filter.group !== undefined) filter.group = snapshot.filter.group;
	if (snapshot.filter.whole) filter.whole = true;
	if (snapshot.filter.place !== undefined) filter.place = snapshot.filter.place;
	if (snapshot.filter.builtin !== undefined) filter.builtin = snapshot.filter.builtin;
	if (snapshot.filter.color !== undefined) filter.color = snapshot.filter.color;
	return { filter, tree: [...new Set(snapshot.tree)].sort() };
}

/** True when two snapshots put the Browser in the exact same state. */
export function sameSnapshot(a: BrowserSnapshot, b: BrowserSnapshot): boolean {
	if (
		a.filter.category !== b.filter.category ||
		a.filter.group !== b.filter.group ||
		!!a.filter.whole !== !!b.filter.whole ||
		a.filter.place !== b.filter.place ||
		a.filter.builtin !== b.filter.builtin ||
		a.filter.color !== b.filter.color ||
		a.filter.query !== b.filter.query ||
		a.filter.chips.length !== b.filter.chips.length
	) {
		return false;
	}
	for (let i = 0; i < a.filter.chips.length; i++) if (a.filter.chips[i] !== b.filter.chips[i]) return false;
	if (a.tree.length !== b.tree.length) return false;
	for (let i = 0; i < a.tree.length; i++) if (a.tree[i] !== b.tree[i]) return false;
	return true;
}

/** Short label for the tooltip of the Back and Forward buttons. */
export function describeSnapshot(snapshot: BrowserSnapshot): string {
	const { filter } = snapshot;
	const category = filter.category !== 'all' ? CATEGORIES.find((c) => c.id === filter.category)?.label : undefined;
	const where = [category, filter.group].filter(Boolean).join(' > ');
	const query = filter.query.trim();
	const parts = query ? [`"${query}"${where ? ` in ${where}` : ''}`] : [where || (filter.color === 1 ? 'Favorites' : 'All')];
	if (filter.builtin !== undefined) parts.push(filter.builtin ? '(built in)' : '(not built in)');
	return parts.join(' ');
}

/**
 * Browser-style Back/Forward stack. Pushing a new state drops any forward states, skips consecutive duplicates, and
 * supports replacing the current entry so typing one search term stays one history stop.
 */
export class BrowserHistory {
	private entries: BrowserSnapshot[] = [];
	private index = -1;
	private readonly limit: number;

	constructor(saved?: BrowserHistoryState, limit = DEFAULT_LIMIT) {
		this.limit = limit;
		if (!saved || !Array.isArray(saved.entries) || !saved.entries.length) return;
		this.entries = saved.entries
			.filter((entry) => entry && typeof entry === 'object' && entry.filter && Array.isArray(entry.tree))
			.slice(-limit)
			.map(cloneSnapshot);
		if (!this.entries.length) return;
		this.index = Math.max(0, Math.min(this.entries.length - 1, Number.isInteger(saved.index) ? saved.index : this.entries.length - 1));
	}

	/** The entry at `index`, which every caller keeps inside the stack. */
	private entry(index: number): BrowserSnapshot {
		return must(this.entries[index], 'the history entry');
	}

	/** Seeds the stack on start, or appends the initial state if a restored stack points somewhere else. */
	seed(snapshot: BrowserSnapshot): void {
		const next = cloneSnapshot(snapshot);
		if (!this.entries.length) {
			this.entries = [next];
			this.index = 0;
			return;
		}
		if (!sameSnapshot(this.entry(this.index), next)) this.push(next);
	}

	/** Records a new stop, or updates the current one when `replace` is set. Returns true when history changed. */
	push(snapshot: BrowserSnapshot, options?: { replace?: boolean }): boolean {
		const next = cloneSnapshot(snapshot);
		if (!this.entries.length) {
			this.entries = [next];
			this.index = 0;
			return true;
		}
		if (sameSnapshot(this.entry(this.index), next)) return false;
		if (options?.replace) {
			this.entries.splice(this.index + 1);
			this.entries[this.index] = next;
			return true;
		}
		this.entries.splice(this.index + 1);
		this.entries.push(next);
		if (this.entries.length > this.limit) this.entries.shift();
		this.index = this.entries.length - 1;
		return true;
	}

	canBack(): boolean {
		return this.index > 0;
	}

	/** How many stops are behind this one. */
	get depth(): number {
		return Math.max(0, this.index);
	}

	canForward(): boolean {
		return this.index >= 0 && this.index < this.entries.length - 1;
	}

	peekBack(): BrowserSnapshot | undefined {
		return this.canBack() ? cloneSnapshot(this.entry(this.index - 1)) : undefined;
	}

	peekForward(): BrowserSnapshot | undefined {
		return this.canForward() ? cloneSnapshot(this.entry(this.index + 1)) : undefined;
	}

	back(): BrowserSnapshot | undefined {
		if (!this.canBack()) return undefined;
		this.index--;
		return cloneSnapshot(this.entry(this.index));
	}

	forward(): BrowserSnapshot | undefined {
		if (!this.canForward()) return undefined;
		this.index++;
		return cloneSnapshot(this.entry(this.index));
	}

	toState(): BrowserHistoryState {
		return { entries: this.entries.map(cloneSnapshot), index: this.index };
	}
}
