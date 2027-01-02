// What the Browser offers as buttons on its first screen and in Drums, so a sound is a tap or two away with no typing: the
// sounds added last, the usual kinds of sound, and the drum machines, the ones used last first.
import type { CatalogItem } from './catalog.ts';
import type { PlaceFilter } from './places.ts';

export interface PickButton {
	label: string;
	to: PlaceFilter;
}

const MAX_RECENT = 12;

/** What a track is usually made of, as the search that finds it. */
export const KINDS: readonly PickButton[] = [
	{ label: 'Kick', to: { category: 'drums', query: 'kick' } },
	{ label: 'Snare', to: { category: 'drums', query: 'snare' } },
	{ label: 'Clap', to: { category: 'drums', query: 'clap' } },
	{ label: 'Hats', to: { category: 'drums', query: 'hihat' } },
	{ label: 'Percussion', to: { category: 'drums', query: 'percussion' } },
	{ label: 'Break', to: { category: 'samples', query: 'breaks' } },
	{ label: 'Waves', to: { category: 'sounds', group: 'Synths' } },
	{ label: 'Bass', to: { category: 'sounds', query: 'bass' } },
	{ label: 'Lead', to: { category: 'sounds', query: 'lead' } },
	{ label: 'Pad', to: { category: 'sounds', query: 'pad' } },
	{ label: 'Keys', to: { category: 'sounds', query: 'piano' } },
	{ label: 'Strings', to: { category: 'sounds', query: 'strings' } },
	{ label: 'Voice', to: { category: 'all', query: 'voice' } },
];

/** The machines most tracks use, by the start of the name on them. */
const KITS = ['Roland TR-909', 'Roland TR-808', 'Roland TR-707', 'Roland TR-606', 'LinnDrum', 'Linn LM-1', 'Oberheim DMX', 'Roland CR-78'];

/** `id` added now, in front. */
export const withRecent = (recent: readonly string[], id: string): string[] => [id, ...recent.filter((one) => one !== id)].slice(0, MAX_RECENT);

/** The sounds added last that are still there. A function or a song is no sound to pick again. */
export function recentItems(items: readonly CatalogItem[], recent: readonly string[]): CatalogItem[] {
	const byId = new Map(items.map((item) => [item.id, item]));
	return recent.flatMap((id) => {
		const item = byId.get(id);
		return item && item.kind !== 'function' && item.kind !== 'song' ? [item] : [];
	});
}

/** The drum machines as buttons: the ones of the sounds added last, the user's own kits, then the usual ones. */
export function kitButtons(items: readonly CatalogItem[], recent: readonly CatalogItem[]): PickButton[] {
	const kits = new Map<string, string>();
	for (const item of items) if (item.category === 'drums' && item.group && item.groupLabel) kits.set(item.groupLabel, item.group);
	const own = items.flatMap(({ category, groupLabel, place }) => (category === 'drums' && groupLabel && place === 'project' ? [groupLabel] : []));
	const labels = [...recent.flatMap(({ category, groupLabel }) => (category === 'drums' && groupLabel ? [groupLabel] : [])), ...own, ...KITS];
	return [...new Set(labels)].flatMap((label) => {
		const group = kits.get(label);
		return group ? [{ label, to: { category: 'drums' as const, group } }] : [];
	});
}
