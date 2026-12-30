// What a row of the Browser's page says: its icon, the label of a variation, the tooltip and state of a saved search.
import type { BrowserFilterState } from './browser.ts';
import { CATEGORIES, type CatalogItem, type SavedSearch } from './catalog.ts';

/** A variation of a sample as Strudel names it: `bd:3`, or the variation's own name. */
export function variationLabel(item: CatalogItem, index: number): string {
	return `${item.label}:${item.variations?.[index] ?? index}`;
}

/** The word for a drum's short name: `Kick` beside `bd`, which the code needs. */
export const wordOf = (item: CatalogItem): string => (item.category === 'drums' ? (item.names?.find((name) => name.toLowerCase() !== item.label.toLowerCase()) ?? '') : '');

/** Where a row's item is from: its machine, pack or folder. Nothing in a picked group, which says it already. */
export function sourceOf(item: CatalogItem, filter: BrowserFilterState): string {
	if (filter.group && (!item.detail || item.detail === item.groupLabel || item.detail === item.group)) return '';
	const from = item.detail ?? (item.group === '.' ? '' : item.group);
	// `github:tidalcycles/dirt-samples` is `dirt-samples`; what comes with Strudel needs no word.
	return from === 'Default samples' ? '' : from.replace(/^github:[^/]+\//, '');
}

/** The icon of a row: its kind, or for a sound the icon of its category. */
export function iconOf(item: CatalogItem): string {
	if (item.kind === 'render') return 'render';
	if (item.kind !== 'sound') return item.kind;
	return CATEGORIES.find((c) => c.id === item.category)?.icon ?? 'sample';
}

/** A saved search in words, for its tooltip. `colorNames` are the user's names of the colors 1 to 7. */
export function describeSearch(search: SavedSearch, colorNames: readonly string[]): string {
	return [search.query && `"${search.query}"`, search.category !== 'all' && search.category, search.color && colorNames[search.color - 1], ...search.chips].filter(Boolean).join(', ');
}

/** The saved search is what the filter shows now. */
export function isSavedSearch(search: SavedSearch, filter: BrowserFilterState): boolean {
	return search.query === filter.query && search.category === filter.category && search.color === filter.color && search.place === filter.place && search.builtin === filter.builtin && search.chips.join() === filter.chips.join();
}
