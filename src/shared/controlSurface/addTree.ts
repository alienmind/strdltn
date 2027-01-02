// What the + and the Swap button of a surface offer (menu.ts walks it): the sounds and snippets of the Browser sorted as an
// instrument sorts them, and the devices the picked part can take, by the table of the Rack's own + (rack/addPlaces.ts).
import type { NewPart } from '../addPart.ts';
import type { CatalogItem } from '../catalog.ts';
import { melodySounds } from '../partSound.ts';
import { ADD_CATEGORIES, addGroups } from '../rack/addPlaces.ts';
import { machineName } from '../rack/machines.ts';
import type { RackAddable } from '../rack/types.ts';
import type { MenuEntry } from './menu.ts';
import type { NameChoice } from './nameTree.ts';

/** `item`: what the preview plays, an item of the Browser. */
export type AddChoice = { item?: string } & ({ type: 'part'; part: NewPart } | { type: 'line'; item: string } | { type: 'effect'; kind: string } | { type: 'variation'; of: string; index: number } | { type: 'song'; item: string } | { type: 'newSong' } | { type: 'scale'; value: string } | { type: 'chromatic'; on: boolean } | { type: 'bars'; bars: number } | NameChoice);
export type AddEntry = MenuEntry<AddChoice>;

export interface AddSource {
	items: readonly CatalogItem[];
	/** The ids of the sounds and snippets with the star. */
	favorites: ReadonlySet<string>;
	recent: readonly AddEntry[];
	/** The picked part, with what it can still take. */
	part?: { name: string; addable: readonly RackAddable[] };
}

const byLabel = (a: AddEntry, b: AddEntry) => a.label.localeCompare(b.label, 'en', { numeric: true });

/** Groups in the order of `first`, then by name. A group of one list only is that list. */
function grouped<Item>(items: readonly Item[], groupOf: (item: Item) => string, entry: (item: Item) => AddEntry, first: readonly string[] = []): AddEntry[] {
	const groups = new Map<string, Item[]>();
	for (const item of items) groups.set(groupOf(item), [...(groups.get(groupOf(item)) ?? []), item]);
	const rank = (label: string) => (first.includes(label) ? first.indexOf(label) : first.length);
	return [...groups]
		.map(([label, members]): AddEntry => ({ label, detail: `${members.length} to choose from`, entries: () => members.map(entry) }))
		.sort((a, b) => rank(a.label) - rank(b.label) || byLabel(a, b));
}

const tagOf = (item: CatalogItem, group: string) => item.tags.find((tag) => tag.startsWith(`${group}/`))?.slice(group.length + 1);

const bareKit = (bank: string) => machineName(bank).replace(/^(Roland|Korg|Yamaha|Linn|Akai|Alesis|Boss|Casio|E-mu|Simmons) /, '');

/** The ones most songs use, before the others of their maker. */
const KNOWN_KITS = ['TR-909', 'TR-808', 'TR-707', 'TR-606', 'TR-505', 'LinnDrum', 'LM-1', 'DMX'];
const kitRank = (bank: string) => (KNOWN_KITS.includes(bareKit(bank)) ? KNOWN_KITS.indexOf(bareKit(bank)) : KNOWN_KITS.length);

/** Kits by maker: a press on one makes a drum part that plays it. */
function kits(items: readonly CatalogItem[]): AddEntry[] {
	const banks = new Map<string, CatalogItem[]>();
	for (const item of items) if (item.category === 'drums' && item.bank) banks.set(item.bank, [...(banks.get(item.bank) ?? []), item]);
	const all = [...banks].map(([bank, sounds]) => ({ bank, sounds, maker: sounds.map((sound) => tagOf(sound, 'Maker')).find(Boolean) ?? 'Other makers' })).sort((a, b) => kitRank(a.bank) - kitRank(b.bank));
	return grouped(all, ({ maker }) => maker, ({ bank, sounds }) => {
		const heard = sounds.find(({ label }) => label === 'bd') ?? sounds[0];
		return { label: bareKit(bank), detail: `${machineName(bank)}, ${sounds.length} sounds`, choice: { type: 'part', part: { kind: 'drums', bank }, ...(heard ? { item: heard.id } : {}) } };
	}, ['Roland', 'Linn', 'Korg', 'Akai', 'Yamaha', 'Simmons', 'E-mu']);
}

const line = (item: CatalogItem): AddEntry => ({ label: item.label, detail: [item.label, item.detail].filter(Boolean).join(', '), choice: { type: 'line', item: item.id } });

const DRUM_ORDER = ['Kick', 'Snare', 'Clap', 'Hihat', 'Tom', 'Cymbal', 'Rim', 'Percussion', 'Loop', 'FX'];

function drums(items: readonly CatalogItem[]): AddEntry[] {
	const single = items.filter((item) => item.kind === 'sound' && item.category === 'drums' && item.bank);
	return [
		{ label: 'Strudel drums', detail: 'The sounds Strudel starts with', choice: { type: 'part', part: { kind: 'drums' }, item: 'sound:bd' } },
		...kits(items),
		{ label: 'Single sounds', detail: 'One drum as a part of its own', entries: () => grouped(single, (item) => tagOf(item, 'Drums') ?? 'Other', (item) => ({ ...line(item), label: bareKit(item.bank ?? '') }), DRUM_ORDER) },
	];
}

const SOUND_ORDER = ['Oscillator', 'Bass', 'Lead', 'Pad', 'Keys', 'Plucked', 'Strings', 'Brass'];

/** The waves first, the short names of the same ones after them. */
const KNOWN_WAVES = ['sawtooth', 'square', 'triangle', 'sine', 'supersaw', 'pulse'];
const waveRank = ({ label }: CatalogItem) => (KNOWN_WAVES.includes(label) ? KNOWN_WAVES.indexOf(label) : KNOWN_WAVES.length);

/** The installed firmwares of the FM-1 that play in the song. Each needs the line that loads it. */
const firmwares = (items: readonly CatalogItem[]): AddEntry[] =>
	items.filter((item) => item.kind === 'firmware' && !item.available && item.runtime !== 'hardware').map((item) => {
		const sound = `${item.sound}:${item.id.slice('firmware:'.length)}`;
		const load = item.runtime !== 'fwsc' && item.url ? { load: item.url } : {};
		return { label: item.label, detail: [item.label, item.detail].filter(Boolean).join(', '), choice: { type: 'part', part: { kind: 'melody', sound, ...load }, item: item.id } };
	});

/** What a melody can be played with. */
export function instruments(items: readonly CatalogItem[]): AddEntry[] {
	const list = grouped([...melodySounds(items)].sort((a, b) => waveRank(a) - waveRank(b)), (item) => tagOf(item, 'Sounds') ?? item.group, (item) => {
		const label = item.label.replace(/^gm_/, '').replaceAll('_', ' ');
		return { label, detail: `${label}, ${item.group}`, choice: { type: 'part', part: { kind: 'melody', sound: item.sound ?? item.label }, item: item.id } };
	}, SOUND_ORDER);
	const own = firmwares(items);
	return own.length ? [...list, { label: 'FM-1', detail: `${own.length} installed`, entries: () => own }] : list;
}

/** The devices of a part: a category with one group only has no list in between. */
export function devices(addable: readonly RackAddable[]): AddEntry[] {
	const groups = addGroups(addable);
	return ADD_CATEGORIES.flatMap((category): AddEntry[] => {
		const own = groups.filter((group) => group.category === category);
		const lists = own.map(({ group, items }): AddEntry => ({ label: group || category, detail: items.map(({ title }) => title).join(', '), entries: () => items.map(({ kind, title }) => ({ label: title, detail: title === kind ? title : `${title} (${kind})`, choice: { type: 'effect', kind } })) }));
		const [only] = lists;
		if (!only) return [];
		return [{ label: category, detail: own.map(({ group }) => group).filter(Boolean).join(', '), entries: lists.length === 1 ? (only.entries ?? (() => [])) : () => lists }];
	});
}

/** Behind the + button. */
export function addTree({ items, favorites, recent, part }: AddSource): AddEntry[] {
	const snippets = items.filter((item) => item.kind === 'snippet' && !['effect', 'function', 'song'].includes(item.group));
	const samples = items.filter((item) => item.kind === 'sound' && item.category === 'samples');
	const starred = items.filter((item) => favorites.has(item.id) && ['sound', 'snippet'].includes(item.kind));
	return [
		{ label: 'Drums', detail: 'A drum part with a kit', entries: () => drums(items) },
		{ label: 'Instruments', detail: 'A melody part with a sound', entries: () => instruments(items) },
		{ label: 'Audio', detail: 'A part to record a microphone into', choice: { type: 'part', part: { kind: 'audio' } } },
		...(part ? [{ label: 'On this part', detail: `Effects and devices of ${part.name}`, entries: () => devices(part.addable) }] : []),
		{ label: 'Samples', detail: 'A sample as a part of its own', entries: () => grouped(samples, ({ group }) => group, line) },
		{ label: 'Snippets', detail: 'A piece of a song', entries: () => grouped(snippets, ({ group }) => group, line) },
		...(starred.length ? [{ label: 'Favorites', detail: 'What has the star in the Browser', entries: () => starred.map(line) }] : []),
		...(recent.length ? [{ label: 'Recent', detail: 'What you added last', entries: () => [...recent] }] : []),
	];
}

/** Behind Sets: a new song, and the songs of the Browser, the user's own first. */
export function songTree(items: readonly CatalogItem[]): AddEntry[] {
	const songs = items.filter((item) => item.kind === 'song');
	const song = (item: CatalogItem): AddEntry => ({ label: item.label, detail: [item.label, item.detail].filter(Boolean).join(', '), choice: { type: 'song', item: item.id } });
	const own = songs.filter(({ place }) => place === 'project');
	const groups = grouped(songs.filter(({ place }) => place !== 'project'), ({ group }) => group, song);
	return [{ label: 'New song', detail: 'A file of your own with a kick', choice: { type: 'newSong' } }, ...(own.length ? [{ label: 'Your songs', detail: `${own.length} to choose from`, entries: () => own.map(song) }] : []), ...groups];
}

/** Behind Swap with a pad of the Drum Rack picked: the samples its machine has of that drum. */
export function variationTree(items: readonly CatalogItem[], sound: string, bank: string | undefined): AddEntry[] {
	const base = sound.split(':')[0] ?? sound;
	const item = items.find((one) => one.kind === 'sound' && one.label === base && one.bank === bank) ?? items.find((one) => one.kind === 'sound' && one.label === base);
	const count = item?.count ?? 1;
	if (!item || count < 2) return [];
	return Array.from({ length: count }, (_, index) => ({ label: index ? `${base}:${index}` : base, detail: `${base}, sample ${index + 1} of ${count}`, choice: { type: 'variation', of: sound, index, item: item.id } }));
}

/** Behind Swap: another kit for a drum part, another sound for a melody. */
export function swapTree(items: readonly CatalogItem[], kind: 'drums' | 'melody'): AddEntry[] {
	return kind === 'drums' ? kits(items) : instruments(items);
}
