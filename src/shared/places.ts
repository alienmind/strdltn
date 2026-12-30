// Where the Browser's list stands and what it shows there: the places a user walks through (All, Drums, Roland TR-909),
// the path back, the kinds a search found, and what an empty list says. Pure: the page (src/browser/) draws it.
import type { BrowserFilterState } from './browser.ts';
import { CATEGORIES, type CatalogItem, type CategoryId, colorsOf, inCategory, parentOf, type UserIndex } from './catalog.ts';
import { machineOf } from './rack/machines.ts';
import { describeSearch } from './rowText.ts';
import { type Found, groupItems, searchItems } from './search.ts';

/** What the filter becomes when a place is picked. The search and the filters start anew there. */
export type PlaceFilter = Partial<BrowserFilterState>;

export interface PlaceRow {
	key: string;
	icon: string;
	label: string;
	count?: number;
	title?: string;
	to: PlaceFilter;
	/** What the row's button types: `.bank("...")` of a drum machine. */
	insert?: string;
	/** The drum machine whose sounds these are, by its bank: the row shows its picture. */
	bank?: string;
	/** The name of a saved search, which a menu can delete. */
	saved?: string;
}

/** A category with more items than this shows its groups first; a shorter one is read faster as one list. */
const MANY = 40;
/** The color that is called Favorites until the user gives it another name. */
export const FAVORITES = 1;

/** Something but the place narrows the list. */
export const isNarrowed = (filter: BrowserFilterState): boolean => !!(filter.query.trim() || filter.chips.length || filter.color || filter.place || filter.builtin !== undefined);

/** A place in full: what a pick leaves of the filter before it. */
export const placeFilter = (to: PlaceFilter): BrowserFilterState => ({ category: 'all', query: '', chips: [], ...to });

const labelOf = (category: CategoryId): string => CATEGORIES.find((one) => one.id === category)?.label ?? category;
/** Songs beside the project file have no folder to name. */
const groupLabel = (label: string): string => (label === '.' ? 'Top folder' : label);

const favorites = (items: CatalogItem[], user: UserIndex): PlaceRow => ({
	key: 'favorites',
	icon: 'star',
	label: user.colorNames[FAVORITES - 1] ?? 'Favorites',
	count: items.filter((item) => colorsOf(item, user).includes(FAVORITES)).length,
	title: 'What you gave a star',
	to: { color: FAVORITES },
});

/** Plugins and their kinds show while they are empty: their lists come over the network after the first look. */
const waits = (id: CategoryId): boolean => id === 'plugins' || parentOf(id) === 'plugins';

function categoriesUnder(items: CatalogItem[], parent: CategoryId | undefined): PlaceRow[] {
	return CATEGORIES.flatMap(({ id, icon, label }) => {
		if (id === 'all' || parentOf(id) !== parent) return [];
		const count = items.filter((item) => inCategory(item.category, id)).length;
		return count || waits(id) ? [{ key: `c:${id}`, icon, label, count, to: { category: id } }] : [];
	});
}

function groupsUnder(items: CatalogItem[], category: CategoryId): PlaceRow[] {
	const groups = groupItems(items.filter((item) => inCategory(item.category, category)), false);
	return groups.map(({ key, label, insert, items: own }) => {
		const bank = category === 'drums' ? machineOf(key)?.bank : undefined;
		return { key: `g:${category}|${key}`, icon: 'folder', label: groupLabel(label), count: own.length, to: { category, group: key }, ...(insert ? { insert } : {}), ...(bank ? { bank } : {}) };
	});
}

/** The rows of the first screen: Favorites, the categories, the saved searches. */
function rootPlaces(items: CatalogItem[], user: UserIndex): PlaceRow[] {
	return [
		favorites(items, user),
		...categoriesUnder(items, undefined),
		...user.searches.map(({ name, ...search }) => ({ key: `s:${name}`, icon: 'save', label: name, title: `Saved search: ${describeSearch({ name, ...search }, user.colorNames)}`, to: search, saved: name })),
	];
}

/** The places inside the place the filter names, or undefined when the list shows items there. */
export function placesIn(items: CatalogItem[], user: UserIndex, filter: BrowserFilterState): PlaceRow[] | undefined {
	const { category, group, whole } = filter;
	if (isNarrowed(filter) || group || whole) return undefined;
	if (category === 'all') return rootPlaces(items, user);
	const count = items.filter((item) => inCategory(item.category, category)).length;
	const all: PlaceRow = { key: 'whole', icon: 'all', label: `All of ${labelOf(category)}`, count, to: { category, whole: true } };
	const children = categoriesUnder(items, category);
	if (children.length) return [all, ...children];
	const groups = count > MANY ? groupsUnder(items, category) : [];
	return groups.length > 1 ? [all, ...groups] : undefined;
}

export interface TreeRow extends PlaceRow {
	depth: number;
	/** The id its arrow folds, with whether it is unfolded; none without places inside. */
	fold?: { id: string; open: boolean };
	active: boolean;
}

/** The tree beside the list of a wide Browser: the same places, unfolded where the user did so. */
export function treeRows(items: CatalogItem[], user: UserIndex, filter: BrowserFilterState, open: ReadonlySet<string>): TreeRow[] {
	const rows: TreeRow[] = [{ key: 'all', icon: 'all', label: 'All', count: items.length, to: {}, depth: 0, active: filter.category === 'all' && !filter.color }];
	const add = (place: PlaceRow, depth: number): void => {
		const { category, group, color } = place.to;
		const inside = category && !group && !place.saved ? [...categoriesUnder(items, category), ...groupsUnder(items, category)] : [];
		// The groups of Plugins are the ones of its kinds, which show under each kind.
		const children = inside.some((one) => one.key.startsWith('c:')) ? inside.filter((one) => one.key.startsWith('c:')) : inside;
		const foldable = !!category && children.length > 1;
		const unfolded = foldable && open.has(category);
		rows.push({
			...place,
			...(group ? { icon: '' } : {}),
			depth,
			...(foldable ? { fold: { id: category, open: unfolded } } : {}),
			active: !place.saved && filter.category === (category ?? 'all') && filter.group === group && filter.color === color && (!!category || !!color),
		});
		if (unfolded) for (const child of children) add(child, depth + 1);
	};
	for (const place of rootPlaces(items, user)) add(place, 0);
	return rows;
}

export interface Step {
	label: string;
	to: PlaceFilter;
}

/** The way to the place of the filter, from All. */
export function pathOf(filter: BrowserFilterState, items: CatalogItem[], user: UserIndex): Step[] {
	const steps: Step[] = [{ label: 'All', to: {} }];
	const { category, group, color } = filter;
	const parent = parentOf(category);
	if (parent) steps.push({ label: labelOf(parent), to: { category: parent } });
	if (category !== 'all') steps.push({ label: labelOf(category), to: { category } });
	if (group) steps.push({ label: groupLabel(items.find((item) => item.group === group && inCategory(item.category, category))?.groupLabel ?? group), to: { category, group } });
	if (color) steps.push({ label: user.colorNames[color - 1] ?? 'Color', to: { category, group, color } });
	return steps;
}

export interface Kind extends Step {
	count: number;
	active: boolean;
}

/** What a search found everywhere, by kind: All, the place it looks in, then each category with a count. */
export function kindsOf(everywhere: Found, here: Found, filter: BrowserFilterState, path: readonly Step[]): Kind[] {
	const counts = new Map<CategoryId, number>();
	for (const { category } of everywhere.items) counts.set(category, (counts.get(category) ?? 0) + 1);
	const narrow = { group: undefined, whole: undefined };
	const kinds: Kind[] = [{ label: 'All', count: everywhere.items.length, active: filter.category === 'all', to: { category: 'all', ...narrow } }];
	const inGroup = filter.group ? path.find((step) => step.to.group) : undefined;
	if (inGroup) kinds.push({ label: inGroup.label, count: here.items.length, active: true, to: inGroup.to });
	// The place comes next to All, also when the search finds nothing there, else the user cannot see where it looked.
	const place = inGroup || filter.category === 'all' ? undefined : filter.category;
	if (place) kinds.push({ label: labelOf(place), count: here.items.length, active: true, to: { category: place, ...narrow } });
	for (const [category, count] of [...counts].sort(([, a], [, b]) => b - a)) if (category !== place) kinds.push({ label: labelOf(category), count, active: false, to: { category, ...narrow } });
	return kinds;
}

/** The same search over everything the Browser has. */
export const searchEverywhere = (items: CatalogItem[], filter: BrowserFilterState, user: UserIndex): Found => searchItems(items, { ...filter, category: 'all', group: undefined }, user);

export interface Empty {
	text: string;
	/** A button that leads to what there is. */
	offer?: Step;
}

/** What an empty list says: where it looked, and where there is something. */
export function emptyOf(filter: BrowserFilterState, items: CatalogItem[], everywhere: number, path: readonly Step[]): Empty {
	if (!items.length) return { text: 'Loading...' };
	const query = filter.query.trim();
	if (!query && filter.color === FAVORITES && !filter.chips.length) return { text: 'No favorites yet. Pick a sound and press the star.' };
	if (!query && waits(filter.category) && !items.some((item) => item.kind === 'firmware'))
		return { text: 'Loading the list of The Firmware Hub... Without a network, put a VIBE FM (.wasm) or real FM-1 (.fwsc) firmware in a firmware folder of the project.' };
	const place = path[path.length - 1];
	const inPlace = path.length > 1 && place ? ` in ${place.label}` : '';
	const what = query ? `Nothing for "${query}"` : 'Nothing';
	if (inPlace && everywhere) return { text: `${what}${inPlace}.`, offer: { label: `${everywhere} in All: show them`, to: { category: 'all', group: undefined, whole: undefined, color: undefined } } };
	if (filter.chips.length || filter.builtin !== undefined || filter.place) return { text: `${what}${inPlace} with these filters.`, offer: { label: 'Take the filters off', to: { chips: [], builtin: undefined, place: undefined, color: undefined } } };
	return { text: `${what}${inPlace}.` };
}

/** The line over results that are not quite what was asked. */
export function noteOf(found: Found, query: string): string {
	if (found.how === 'some') return 'Nothing has all of these words. These have some:';
	if (found.how === 'close') return `Nothing is called "${query.trim()}". Nearly it: ${[...new Set(found.words)].slice(0, 3).join(', ')}`;
	return '';
}
