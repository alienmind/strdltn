// Search and filters of the Browser. Plain functions over the items, so the webview and
// the integration test filter the same way. `search.test.ts` holds the cases.
import { CATEGORIES, type CatalogItem, type CategoryId, colorsOf, inCategory, parentOf, type PlaceId, tagsOf, type UserIndex } from './catalog.ts';
import { atWord, isClose, type Phrase, phraseOf, wordsOf } from './phrase.ts';
import { joinPairs, meanings, withoutSmall } from './searchWords.ts';

export interface Filter {
	query: string;
	category: CategoryId;
	/** A group of the category: `Installed`, a bank, a folder. */
	group?: string;
	place?: PlaceId;
	/** True: only what comes with Strudel. False: only what does not (the project, the packs it loads). */
	builtin?: boolean;
	/** 1 to 7: only items with this color. */
	color?: number;
	/** Chosen chips, `Group/Tag`. */
	chips: string[];
}

interface Query {
	words: string[];
	tags: string[];
}

/**
 * The terms of a search. Every term must match. `#kick` matches only tags; a plain term
 * matches the name, the tags and the text of the item (bank, folder, description).
 */
export function parseQuery(query: string): Query {
	const words: string[] = [];
	const tags: string[] = [];
	for (const raw of joinPairs(query.toLowerCase()).split(/\s+/)) {
		if (!raw) continue;
		if (raw.startsWith('#') && raw.length > 1) tags.push(raw.slice(1));
		else if (phraseOf(raw).bare) words.push(raw);
	}
	return { words: withoutSmall(words), tags };
}

/** An item as a search reads it. The items are made anew when anything of them changes, so each is read once. */
interface Read {
	name: Phrase;
	/** Its other names: a function's synonyms, the drum a short name stands for. */
	also: Phrase[];
	/** Where it is from: the machine, the bank, the folder, the pack. */
	from: Phrase;
	text: Phrase;
	code: Phrase;
}
const read = new WeakMap<CatalogItem, Read>();
function readItem(item: CatalogItem): Read {
	let known = read.get(item);
	if (!known) {
		known = {
			name: phraseOf(item.label),
			also: (item.names ?? []).map(phraseOf),
			from: phraseOf([item.groupLabel, item.group, item.detail, item.bank].filter(Boolean).join(' ')),
			text: phraseOf(item.text),
			code: phraseOf(item.kind === 'snippet' ? (item.code ?? '').slice(0, 400) : ''),
		};
		read.set(item, known);
	}
	return known;
}
const tagPhrases = new Map<string, Phrase>();
/** The last part of a tag: `Kick` of `Drums/Kick`. */
function tagPhrase(tag: string): Phrase {
	let known = tagPhrases.get(tag);
	if (!known) tagPhrases.set(tag, (known = phraseOf(tag.slice(tag.lastIndexOf('/') + 1))));
	return known;
}

/** How well one word fits: its exact name first, then a name that starts with it, a word of the name, a tag, where it is from, and the text about it. 0: not at all. */
function fit(item: Read, tags: string[], term: string): number {
	if (!term) return 0;
	if (item.name.bare === term) return 100;
	if (item.also.some(({ bare }) => bare === term)) return 95;
	if (item.name.bare.startsWith(term)) return 80;
	if (item.also.some(({ bare }) => bare.startsWith(term))) return 75;
	if (atWord(item.name, term)) return 60;
	if (tags.some((tag) => atWord(tagPhrase(tag), term))) return 55;
	if (atWord(item.from, term)) return 50;
	if (term.length > 2 && item.name.bare.includes(term)) return 35;
	if (atWord(item.text, term)) return 20;
	return atWord(item.code, term) ? 8 : 0;
}

/** The best fit of a word, of the word without its plural s, and of the words that mean the same. */
function fitWord(item: Read, tags: string[], word: string): number {
	const { exact, same } = meanings(word);
	return Math.max(...exact.map((term) => fit(item, tags, phraseOf(term).bare)), ...same.map((term) => fit(item, tags, term) - 3));
}

/** The letters of `term` in the name in order, with others between: `drk1` finds `DARK-1`. */
function fuzzyName(name: string, term: string): boolean {
	let at = 0;
	for (const letter of phraseOf(term).bare) {
		at = name.indexOf(letter, at) + 1;
		if (!at) return false;
	}
	return true;
}

/**
 * How well an item fits a search: the fit of each word. Where a search is made decides how a firmware matches. Outside Plugins
 * only its exact name finds it (`dark-1`), so a firmware whose long description says "techno" does not crowd a search for
 * sounds and snippets. In Plugins the search is about firmware: the name also with letters left out. A plugin is found
 * everywhere.
 */
function fitQuery(item: CatalogItem, { words, tags: wanted }: Query, tags: string[], inPlugins: boolean): number[] | undefined {
	if (!wanted.every((term) => tags.some((tag) => tagPhrase(tag).bare.includes(phraseOf(term).bare)))) return undefined;
	const known = readItem(item);
	const whole = phraseOf(words.join('')).bare === known.name.bare;
	if (item.kind === 'firmware' && !inPlugins) return !wanted.length && whole ? words.map(() => 100) : undefined;
	if (whole) return words.map(() => 110);
	return words.map((word) => fitWord(known, tags, word) || (inPlugins && item.kind !== 'snippet' && fuzzyName(known.name.bare, word) ? 15 : 0));
}

/**
 * Chips: any chip of a group, and every group that has a chosen chip. `Drums/Kick` with
 * `Drums/Snare` gives kicks and snares; adding `Maker/Roland` keeps the Roland ones.
 */
export function matchesChips(tags: string[], chips: string[]): boolean {
	const groups = new Map<string, string[]>();
	for (const chip of chips) {
		const group = chip.slice(0, chip.indexOf('/'));
		groups.set(group, [...(groups.get(group) ?? []), chip]);
	}
	for (const wanted of groups.values()) if (!wanted.some((chip) => tags.includes(chip))) return false;
	return true;
}

/** What a search found, and how when nothing has all of its words. */
export interface Found {
	items: CatalogItem[];
	/** `some`: they have some of the words. `close`: nothing has the word, these are found by `words`, which are nearly it. */
	how?: 'some' | 'close';
	words?: string[];
}

/** The machines people know, before the others when a search finds a drum of each. */
const KNOWN = ['RolandTR909', 'RolandTR808', 'LinnDrum', 'RolandTR707', 'RolandTR606', 'OberheimDMX', 'LinnLM1', 'RolandCompurhythm78'].map((bank) => bank.toLowerCase());
function rank(item: CatalogItem): number {
	if (item.category !== 'drums') return KNOWN.length + 1;
	const at = KNOWN.indexOf(item.bank?.toLowerCase() ?? '');
	return at < 0 ? KNOWN.length : at;
}
const ORDER = new Map<string, number>(CATEGORIES.map(({ id }, index) => [id, index]));

/** The ones with a fit for every word (or `most`: for as many words as any item has), the best first. */
function best(pool: { item: CatalogItem; fits: number[] }[], most = false): CatalogItem[] {
	const words = (fits: number[]) => fits.filter(Boolean).length;
	const need = most ? pool.reduce((max, { fits }) => Math.max(max, words(fits)), 1) : undefined;
	const sum = (fits: number[]) => fits.reduce((all, one) => all + one, 0);
	return pool
		.filter(({ fits }) => (need === undefined ? fits.every(Boolean) : words(fits) >= need))
		.map(({ item, fits }) => ({ item, fit: sum(fits) }))
		.sort((a, b) => b.fit - a.fit || rank(a.item) - rank(b.item) || (ORDER.get(a.item.category) ?? 0) - (ORDER.get(b.item.category) ?? 0) || a.item.label.localeCompare(b.item.label, undefined, { numeric: true, sensitivity: 'base' }))
		.map(({ item }) => item);
}

/** The words of names and tags that are one letter away from `word`. */
function closeWords(items: CatalogItem[], user: UserIndex, word: string): string[] {
	const term = phraseOf(word).bare;
	if (term.length < 4) return [];
	const near = new Set<string>();
	for (const item of items) {
		if (item.kind === 'firmware') continue;
		const known = readItem(item);
		for (const phrase of [known.name, ...known.also, ...tagsOf(item, user).map(tagPhrase)]) for (const one of wordsOf(phrase)) if (isClose(one, term)) near.add(one);
	}
	return [...near];
}

/** Every filter but the search. */
function passes(item: CatalogItem, filter: Filter, tags: string[], user: UserIndex): boolean {
	if (!inCategory(item.category, filter.category)) return false;
	if (filter.group && item.group !== filter.group) return false;
	if (filter.place && item.place !== filter.place) return false;
	if (filter.builtin !== undefined && (item.place === 'builtin') !== filter.builtin) return false;
	if (filter.color && !colorsOf(item, user).includes(filter.color)) return false;
	return !filter.chips.length || matchesChips(tags, filter.chips);
}

/** The items a filter leaves. With a search they are ranked; without one they keep their order. */
export function searchItems(items: CatalogItem[], filter: Filter, user: UserIndex): Found {
	const pool = items.filter((item) => passes(item, filter, tagsOf(item, user), user));
	const query = parseQuery(filter.query);
	const { words, tags } = query;
	if (!words.length && !tags.length) return { items: pool };
	const inPlugins = filter.category === 'plugins' || parentOf(filter.category) === 'plugins';
	const fitAll = (asked: Query) =>
		pool.flatMap((item) => {
			const fits = fitQuery(item, asked, tagsOf(item, user), inPlugins);
			return fits ? [{ item, fits }] : [];
		});
	const fitted = fitAll(query);
	const all = best(fitted);
	if (all.length || !words.length) return { items: all };
	const some = words.length > 1 ? best(fitted.filter(({ item }) => item.kind !== 'firmware'), true).filter(Boolean) : [];
	if (some.length) return { items: some, how: 'some' };
	const near = words.flatMap((word) => closeWords(pool, user, word));
	const close = new Set(near.flatMap((word) => best(fitAll({ words: [word], tags }))));
	return close.size ? { items: [...close], how: 'close', words: near } : { items: [] };
}

export const filterItems = (items: CatalogItem[], filter: Filter, user: UserIndex): CatalogItem[] => searchItems(items, filter, user).items;

/**
 * The chips to show above the results: every tag of the items in view, by group, with how
 * many items have it. Groups with one chip that every item has say nothing and are left out.
 */
export function chipGroups(items: CatalogItem[], user: UserIndex, order: readonly string[]): { group: string; chips: { tag: string; count: number }[] }[] {
	const counts = new Map<string, number>();
	for (const item of items) for (const tag of tagsOf(item, user)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	const groups = new Map<string, { tag: string; count: number }[]>();
	for (const [tag, count] of counts) {
		const group = tag.slice(0, tag.indexOf('/'));
		groups.set(group, [...(groups.get(group) ?? []), { tag, count }]);
	}
	const rank = (group: string) => {
		const index = order.indexOf(group);
		return index < 0 ? order.length : index;
	};
	return [...groups.entries()]
		.filter(([, chips]) => !(chips.length === 1 && chips[0]?.count === items.length))
		.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
		.map(([group, chips]) => ({ group, chips: chips.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)) }));
}

/** The results under their headings, in the order of first appearance after sorting by heading. */
export function groupItems(items: CatalogItem[], byCategory: boolean): { key: string; label: string; insert?: string; items: CatalogItem[] }[] {
	const groups = new Map<string, { key: string; label: string; insert?: string; rank: number; items: CatalogItem[] }>();
	for (const item of items) {
		const key = byCategory ? item.category : item.group;
		let group = groups.get(key);
		if (!group) groups.set(key, (group = { key, label: byCategory ? key : (item.groupLabel ?? key), insert: byCategory ? undefined : item.groupInsert, rank: byCategory ? 0 : (item.groupRank ?? 0), items: [] }));
		group.items.push(item);
	}
	const list = [...groups.values()];
	for (const group of list) group.items.sort((a, b) => Number(b.featured ?? false) - Number(a.featured ?? false) || a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }));
	if (!byCategory) list.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }));
	return list.map(({ rank: _rank, ...group }) => group);
}
