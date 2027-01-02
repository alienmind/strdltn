// The items of the Browser, and the file `strdltn.index.json` that keeps what the user
// gave them. Both sides import this file: the host builds the items, the webview shows
// them, and `search.ts` filters them on either side.
import type { SoundInfo } from './protocol.ts';
import type { InsertArgument } from './context.ts';
import type { SnippetInfo } from './snippet.ts';
import { firmwareCode, type FirmwareRuntime, HARDWARE_FM1_PROFILES, hardwareFirmwareCode, type HubFirmware, type InstalledFirmware } from './firmware.ts';
import { machineName, machineOf } from './rack/machines.ts';
import { drumName, functionGroup, isPackTag, ownBanks, snippetTags, soundTags, splitBank, splitWords } from './tags.ts';

export type ItemKind = 'sound' | 'snippet' | 'song' | 'function' | 'render' | 'midi' | 'firmware' | 'plugin' | 'tutorial';

/** The rows of "Library" in the Browser. */
export const CATEGORIES = [
	{ id: 'all', label: 'All', icon: 'all' },
	{ id: 'sounds', label: 'Sounds', icon: 'keyboard' },
	{ id: 'drums', label: 'Drums', icon: 'drum' },
	{ id: 'samples', label: 'Samples', icon: 'sample' },
	// Plugins, as in Live: one child per kind of plugin, more kinds to come.
	// FM-1 Synths unifies all FM-1 technologies (VIBE .wasm, real .fwsc, Hardware MIDI) into Installed and Available,
	// flagged with badges and filterable by Runtime/... and Repo/... tag chips.
	{ id: 'plugins', label: 'Plugins', icon: 'plugin' },
	{ id: 'fm1', label: 'FM-1 Synths', icon: 'firmware', parent: 'plugins' },
	// Plugins for the master of a song (src/shared/pluginCatalog.ts).
	{ id: 'webclap', label: 'WebCLAP', icon: 'plugin', parent: 'plugins' },
	// The audio of songs: renders and recordings, next to their song. See src/shared/render.ts.
	{ id: 'renders', label: 'Render', icon: 'render' },
	// The MIDI ports of the machine, from the extension host (src/extension/midi.ts). Desktop only.
	{ id: 'midi', label: 'MIDI', icon: 'midi' },
	{ id: 'songs', label: 'Songs', icon: 'song' },
	{ id: 'snippets', label: 'Snippets', icon: 'snippet' },
	// In the Reference view, not the Library (src/shared/browser.ts, `pageOf`).
	{ id: 'functions', label: 'Functions', icon: 'function' },
	// The stages of the tutorial game, also in the Reference (src/extension/tutorial.ts).
	{ id: 'tutorial', label: 'Tutorial', icon: 'tutorial' },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];
/** A category an item can be in: not All, and not a parent like Plugins, which shows its children's items. */
export type ItemCategory = Exclude<CategoryId, 'all' | 'plugins'>;

/** The parent of a category, for the indented rows of the Library. */
export const parentOf = (id: string): CategoryId | undefined => (CATEGORIES.find((c) => c.id === id) as { parent?: CategoryId } | undefined)?.parent;

/** Whether an item of `category` shows when `picked` is picked: the category itself, or its parent. */
export const inCategory = (category: string, picked: CategoryId): boolean => picked === 'all' || category === picked || parentOf(category) === picked;

/** The rows of "Places": where an item comes from. */
export const PLACES = [
	{ id: 'project', label: 'Current project', icon: 'folder' },
	{ id: 'packs', label: 'Packs', icon: 'pack' },
	{ id: 'builtin', label: 'Built in', icon: 'all' },
] as const;
export type PlaceId = (typeof PLACES)[number]['id'];

/** Seven colors, in the order of Live's collections. The names can be changed by the user. */
export const COLOR_COUNT = 7;
export const DEFAULT_COLOR_NAMES = ['Favorites', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray'];

export interface CatalogItem {
	/** `sound:bd`, `snippet:drums/four`, `song:examples/01.strudel`, `fn:lpf`. Stable across starts: user data hangs on it. */
	id: string;
	kind: ItemKind;
	/** What the row shows. */
	label: string;
	/** Dim text after the label: the bank, the folder, the tags of a snippet. */
	detail?: string;
	category: ItemCategory;
	place: PlaceId;
	/** The heading the row sits under in the results: a bank, a folder, a type. */
	group: string;
	/** What the heading says, where the group's name is not one to read: `Roland TR-909` of the bank `rolandtr909`. */
	groupLabel?: string;
	/** Other names a search finds it by, after its label: a function's synonyms, `Kick` of `bd`. */
	names?: string[];
	/** The ids of the same item under other names: Strudel knows `rolandtr909_bd` as `tr909_bd` too. */
	aliases?: string[];
	/** For a bank heading: what its button types. */
	groupInsert?: string;
	/** Headings sort by this first, then by name: Installed before Available. */
	groupRank?: number;
	tags: string[];
	/** Lower case, everything a search term may match besides name and tags. */
	text: string;
	/** What Enter or the insert button types. Songs have none: they open. */
	insert?: string;
	/** What it types inside the empty parentheses of a call instead, `.midi(|)`: see chooseInsert. */
	argument?: InsertArgument;
	/** A sound with numbered variations. */
	count?: number;
	variations?: string[];
	/** Audio file URLs for sample/wavetable variations, for Browser waveform preview. */
	urls?: string[];
	/** The sound name to preview, and which variation: a firmware of `vibefm1` is picked by its position. */
	sound?: string;
	index?: number;
	/** superdough's type of the sound: a pitched one needs a note to be heard. */
	soundType?: string;
	/** The bank of a drum machine sound, for `.bank("...")`. */
	bank?: string;
	/** For the details pane. */
	description?: string;
	code?: string;
	fields?: { name: string; value: string }[];
	/** A file to open: a snippet or a song, relative to its workspace folder. */
	path?: string;
	/** A cached firmware: the address a song needs in `firmware('...')` to play it. */
	url?: string;
	/** A picture of it, as a webview URL: a firmware's screen. Its row is taller to show it. */
	image?: string;
	/** Before the other rows of its group. */
	featured?: boolean;
	/** A firmware or a plugin that is not installed: a double click installs it. */
	available?: boolean;
	/** A firmware the user installed, which can be uninstalled. One in a folder of the project is their own file. */
	installed?: boolean;
	/** For FM-1 synths: VIBE `.wasm`, emulated `.fwsc`, or real FM-1 hardware over MIDI. */
	runtime?: FirmwareRuntime;
	/** Companion web editor URL for a firmware (e.g. SHRUB's `shrub.audio/editor/`). */
	editorUrl?: string;
	/** External download/product URL for non-redistributable firmwares (e.g. `https://shrub.audio/`). */
	externalUrl?: string;
	/** Name of the firmware repository that provided this marketplace entry. */
	repo?: string;
}

/** What the user gave the items, kept in `strdltn.index.json` of the project. */
export interface UserIndex {
	version: 1;
	colorNames: string[];
	/** Per item id. Colors are 1 to 7. Tags are `Group/Tag`. */
	items: Record<string, { colors?: number[]; tags?: string[] }>;
	searches: SavedSearch[];
}

/** A search kept as a row under Collections, like "Add Label" in Live. */
export interface SavedSearch {
	name: string;
	query: string;
	category: CategoryId;
	place?: PlaceId;
	builtin?: boolean;
	color?: number;
	chips: string[];
}

/** A category kept from an earlier version: Instruments and Firmware are FM-1 Synths now, and an unknown one is All. */
export function knownCategory(id: unknown): CategoryId {
	if (id === 'instruments' || id === 'firmware' || id === 'fm1live') return 'fm1';
	return CATEGORIES.some((c) => c.id === id) ? (id as CategoryId) : 'all';
}

export function emptyUserIndex(): UserIndex {
	return { version: 1, colorNames: [...DEFAULT_COLOR_NAMES], items: {}, searches: [] };
}

/** Reads the file leniently: a hand-edited file with a missing part still works. */
export function readUserIndex(json: unknown): UserIndex {
	const base = emptyUserIndex();
	if (!json || typeof json !== 'object') return base;
	const data = json as Partial<UserIndex>;
	const names = Array.isArray(data.colorNames) ? data.colorNames : [];
	return {
		version: 1,
		colorNames: base.colorNames.map((name, i) => (typeof names[i] === 'string' && names[i] ? names[i] : name)),
		items: data.items && typeof data.items === 'object' ? data.items : {},
		searches: Array.isArray(data.searches) ? data.searches.filter((s) => s && typeof s.name === 'string').map((s) => ({ ...s, category: knownCategory(s.category) })) : [],
	};
}

/** The file as it is written: items without colors or tags are left out, so it stays small and diffs well. */
export function writeUserIndex(index: UserIndex): string {
	const items = Object.fromEntries(
		Object.entries(index.items)
			.filter(([, value]) => value.colors?.length || value.tags?.length)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([id, value]) => [id, { ...(value.colors?.length ? { colors: [...value.colors].sort() } : {}), ...(value.tags?.length ? { tags: [...value.tags].sort() } : {}) }]),
	);
	return `${JSON.stringify({ version: 1, colorNames: index.colorNames, items, searches: index.searches }, null, '\t')}\n`;
}

/** Which Library category a sound belongs to. `own`: the banks among the user's own sounds. */
function soundCategory(sound: SoundInfo, own: ReadonlySet<string>): CatalogItem['category'] {
	if (sound.type === 'firmware') return 'fm1';
	if (sound.tag === 'drum-machines') return 'drums';
	const bank = sound.type === 'sample' ? splitBank(sound.name)?.bank : undefined;
	if (bank && (isPackTag(sound.tag) || (sound.tag === 'local' && own.has(bank)))) return 'drums';
	if (sound.type === 'sample') return 'samples';
	return 'sounds';
}

const TYPE_GROUPS: Record<string, string> = { synth: 'Synths', soundfont: 'Soundfonts', wavetable: 'Wavetables' };

/**
 * Strudel gives the banks of its drum machines a short name too, so the engine lists `rolandtr909_bd` and `tr909_bd`, the same
 * files. A kit of a pack that only has such a name is another kit, with files of its own, and stays. `hidden` are the short ones, `of` the short names of each full one.
 */
function shortNames(sounds: SoundInfo[]): { hidden: Set<string>; of: Map<string, string[]> } {
	const byName = new Map(sounds.map((sound) => [sound.name.toLowerCase(), sound]));
	const hidden = new Set<string>();
	const of = new Map<string, string[]>();
	for (const sound of sounds) {
		const split = splitBank(sound.name);
		const full = split && machineOf(split.bank)?.bank;
		if (!full || full.toLowerCase() === split.bank.toLowerCase()) continue;
		const same = byName.get(`${full}_${split.sound}`.toLowerCase());
		if (!same || !sound.urls?.length || same.urls?.join() !== sound.urls.join()) continue;
		hidden.add(sound.name);
		of.set(same.name, [...(of.get(same.name) ?? []), sound.name]);
	}
	return { hidden, of };
}

/** One row per sound of the engine's list. The firmware host (`vibefm1`) has none: its firmwares are firmwareItems. */
export function soundItems(sounds: SoundInfo[]): CatalogItem[] {
	const items: CatalogItem[] = [];
	const short = shortNames(sounds);
	const own = ownBanks(sounds.filter(({ tag }) => tag === 'local').map(({ name }) => name));
	for (const sound of sounds) {
		if (short.hidden.has(sound.name)) continue;
		const category = soundCategory(sound, own);
		const place: PlaceId = sound.tag === 'local' ? 'project' : isPackTag(sound.tag) ? 'packs' : 'builtin';
		const tags = soundTags(sound);
		// A firmware host (`vibefm1`) is shown by its firmwares, in the Firmware category: see firmwareItems.
		if (sound.type === 'firmware') continue;
		const split = splitBank(sound.name);
		const inBank = category === 'drums' && split;
		const group =
			category === 'drums'
				? split
					? split.bank
					: 'Other'
				: category === 'samples'
					? sound.tag === 'local'
						? 'Local samples'
						: isPackTag(sound.tag)
							? sound.tag
							: 'Default samples'
					: (TYPE_GROUPS[sound.type] ?? 'Other');
		items.push({
			id: `sound:${sound.name}`,
			kind: 'sound',
			label: inBank ? split.sound : sound.name,
			detail: inBank ? machineName(split.bank) : undefined,
			category,
			place,
			group,
			...(inBank ? { groupLabel: machineName(split.bank) } : {}),
			...(category === 'drums' && drumName(split?.sound ?? sound.name) ? { names: [drumName(split?.sound ?? sound.name) ?? ''] } : {}),
			...(short.of.has(sound.name) ? { aliases: (short.of.get(sound.name) ?? []).map((name) => `sound:${name}`) } : {}),
			groupInsert: inBank ? `.bank("${split.bank}")` : undefined,
			tags,
			// Not the type of a sample, which most sounds are, nor the name of the drum machines' pack.
			text: [sound.name, ...(short.of.get(sound.name) ?? []), sound.type === 'sample' ? '' : sound.type, isPackTag(sound.tag) || sound.tag === 'local' ? sound.tag : ''].filter(Boolean).join(' ').toLowerCase(),
			insert: sound.name,
			count: sound.count > 1 ? sound.count : undefined,
			variations: sound.variations,
			...(sound.urls?.length ? { urls: sound.urls } : {}),
			sound: sound.name,
			soundType: sound.type,
			bank: inBank ? split.bank : undefined,
		});
	}
	return items;
}

export function snippetItem(snippet: SnippetInfo, path?: string): CatalogItem {
	const field = (name: string) => snippet.fields.find((entry) => entry.name === name)?.value;
	const details = field('details') ?? '';
	return {
		id: `snippet:${snippet.name}`,
		kind: 'snippet',
		label: snippet.title,
		detail: splitWords(field('tags')).join(', ') || undefined,
		category: 'snippets',
		place: 'project',
		group: snippet.category ?? (snippet.folder || 'Other'),
		tags: snippetTags(snippet.fields, snippet.category),
		// A search reads the code apart, after everything else.
		text: [snippet.name, details].join(' ').toLowerCase(),
		insert: snippet.code,
		description: details,
		code: snippet.code,
		fields: snippet.fields,
		path,
	};
}

/** A `.strudel` file of the workspace. `path` is relative to the workspace, with `/`. */
export function songItem(path: string): CatalogItem {
	const cut = path.lastIndexOf('/');
	const name = path.slice(cut + 1).replace(/\.strudel$/, '');
	return {
		id: `song:${path}`,
		kind: 'song',
		label: name,
		detail: cut >= 0 ? path.slice(0, cut) : undefined,
		category: 'songs',
		place: 'project',
		group: cut >= 0 ? path.slice(0, cut) : '.',
		tags: [],
		text: path.toLowerCase(),
		path,
	};
}

/**
 * A render or a recording of a song, a `.wav` or `.mp3` beside it. `song` is the song's path; the row sits under the
 * song's name, so the takes of one song are together.
 */
export function renderItem(path: string, song: string): CatalogItem {
	const cut = path.lastIndexOf('/');
	const file = path.slice(cut + 1);
	const songName = song.slice(song.lastIndexOf('/') + 1).replace(/\.strudel$/, '');
	return {
		id: `render:${path}`,
		kind: 'render',
		label: file,
		detail: cut >= 0 ? path.slice(0, cut) : undefined,
		category: 'renders',
		place: 'project',
		group: songName,
		tags: [],
		text: path.toLowerCase(),
		path,
	};
}

/**
 * A MIDI port of the machine. An output (an instrument) types `.midi('name')`, an input (a controller or a keyboard)
 * `const cc = await midin('name')`; inside a string, the name alone. Single quotes: Strudel reads a double-quoted
 * string as mini-notation, so `"MPK mini 3"` is a pattern of three words, and midin refuses a pattern. The id carries the name, so colors and tags stay
 * with a device across starts.
 */
export function midiItem(name: string, direction: 'out' | 'in'): CatalogItem {
	return {
		id: `midi:${direction}:${name}`,
		kind: 'midi',
		label: name,
		detail: direction === 'out' ? 'output' : 'input',
		category: 'midi',
		place: 'builtin',
		group: direction === 'out' ? 'Outputs: instruments' : 'Inputs: controllers',
		tags: [],
		text: `${name} midi ${direction === 'out' ? 'output instrument synth' : 'input controller keyboard'}`.toLowerCase(),
		insert: direction === 'out' ? `.midi('${quoted(name)}')` : `const cc = await midin('${quoted(name)}')`,
		argument: { calls: direction === 'out' ? ['midi'] : ['midin', 'midikeys'], text: `'${quoted(name)}'` },
	};
}

/** A device's name inside single quotes: a backslash or a quote in it is escaped. */
const quoted = (name: string) => name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/**
 * The FM-1 Synths of Plugins: Installed, one row per firmware the host found on disk, then Available, the hub's
 * firmwares that are not installed. A firmware in a `firmware/` folder wins over a cached one of the same id, as it does
 * in the engine. `engine` is the firmwares the engine of a song knows, in its order: those rows can play a test note, by
 * their position, as `vibefm1:3` would. `images` is the picture of each item's screen, by item id. An Available row keeps
 * the id it will have once installed, so its colors and tags stay with it.
 */
const RUNTIME_TAGS: Record<FirmwareRuntime, string> = {
	vibe: 'Runtime/VIBE WASM',
	fwsc: 'Runtime/FM-1 Emulated',
	hardware: 'Runtime/Hardware MIDI',
};

const describe = (fw: { name: string; version?: string; author?: string }) => [fw.version && `v${fw.version.replace(/^v/i, '')}`, fw.author].filter(Boolean).join('  ') || undefined;

const firmwareTags = (fw: { author?: string; runtime?: FirmwareRuntime; repo?: string }) => [
	'Source/Firmware',
	'Sounds/Synth',
	RUNTIME_TAGS[fw.runtime ?? 'vibe'],
	...(fw.repo ? [`Repo/${fw.repo}`] : []),
	...(fw.author ? [`Maker/${fw.author}`] : []),
];

const textOf = (fw: { id: string; name: string; author?: string; license?: string; description?: string; runtime?: FirmwareRuntime; repo?: string }) =>
	[fw.id, fw.name, fw.author ?? '', fw.license ?? '', fw.description ?? '', fw.runtime ?? 'vibe', fw.repo ?? '', 'firmware vibe fm fm-1 synth plugin'].join(' ').toLowerCase();

/** An installed firmware's row. `index` is its place in the engine's list, for a test note. */
function installedItem(fw: InstalledFirmware, engine: string[], fm1Engine: string[], images: Record<string, string>): CatalogItem {
	const runtime: FirmwareRuntime = fw.runtime ?? 'vibe';
	const index = runtime === 'fwsc' ? fm1Engine.indexOf(fw.id) : engine.indexOf(fw.id);
	const id = `firmware:${fw.id}`;
	const snippet = firmwareCode(fw.id, runtime);
	return {
		id,
		kind: 'firmware',
		label: fw.name,
		detail: describe(fw),
		category: 'fm1',
		place: 'project',
		group: 'Installed',
		groupRank: 0,
		tags: firmwareTags({ ...fw, runtime }),
		text: textOf({ ...fw, runtime }),
		insert: snippet.code,
		sound: runtime === 'fwsc' ? 'fm1' : 'vibefm1',
		...(index >= 0 ? { index } : {}),
		soundType: 'firmware',
		runtime,
		editorUrl: fw.editor,
		description: fw.description,
		// What insert types, with the load line a cached one also gets when the song has none (firmwareLoadEdit).
		code: fw.url && runtime === 'vibe' ? `firmware('${fw.url}')\n${snippet.code}` : snippet.code,
		fields: [
			{ name: 'id', value: snippet.name },
			{ name: 'runtime', value: runtime === 'fwsc' ? 'FM-1 .fwsc (fm1-emu)' : 'VIBE FM (.wasm)' },
			...(fw.version ? [{ name: 'version', value: fw.version }] : []),
			...(fw.author ? [{ name: 'author', value: fw.author }] : []),
			...(fw.license ? [{ name: 'license', value: fw.license }] : []),
			{ name: fw.from === 'cache' ? 'downloaded from' : 'file', value: fw.url ?? fw.path },
		],
		...(fw.from === 'user' ? { installed: true } : {}),
		path: fw.path,
		url: fw.url,
		image: images[id],
	};
}

/** A real FM-1 played over desktop MIDI. */
function hardwareItem(profile: (typeof HARDWARE_FM1_PROFILES)[number], images: Record<string, string>): CatalogItem {
	const id = `firmware:${profile.id}`;
	const snippet = hardwareFirmwareCode(profile);
	return {
		id,
		kind: 'firmware',
		label: profile.name,
		detail: profile.author,
		category: 'fm1',
		place: 'builtin',
		group: 'Installed',
		groupRank: 0,
		tags: firmwareTags({ author: profile.author, runtime: 'hardware' }),
		text: `${textOf({ ...profile, runtime: 'hardware' })} midi hardware`.toLowerCase(),
		insert: snippet.code,
		sound: 'midi',
		soundType: 'firmware',
		runtime: 'hardware',
		editorUrl: profile.editor,
		description: profile.description,
		code: snippet.code,
		fields: [
			{ name: 'runtime', value: 'Real M-VAVE FM-1 over desktop MIDI' },
			{ name: 'port', value: profile.defaultPort },
			{ name: 'CC map', value: Object.entries(profile.midimap).map(([k, v]) => `${k}=CC${v}`).join(', ') },
			{ name: 'author', value: profile.author },
			{ name: 'license', value: profile.license },
			...(profile.editor ? [{ name: 'editor', value: profile.editor }] : []),
		],
		image: images[id],
	};
}

/** A firmware of the hub that is not installed. */
function hubItem(fw: HubFirmware, images: Record<string, string>): CatalogItem {
	const runtime: FirmwareRuntime = fw.runtime ?? 'vibe';
	const id = `firmware:${fw.id}`;
	const snippet = firmwareCode(fw.id, runtime);
	return {
		id,
		kind: 'firmware',
		label: fw.name,
		detail: describe(fw),
		category: 'fm1',
		place: 'packs',
		group: 'Available',
		groupRank: 1,
		tags: firmwareTags({ ...fw, runtime }),
		text: textOf({ ...fw, runtime }),
		sound: runtime === 'fwsc' ? 'fm1' : 'vibefm1',
		soundType: 'firmware',
		runtime,
		editorUrl: fw.editor,
		externalUrl: fw.externalUrl,
		repo: fw.repo,
		available: true,
		description: fw.description,
		code: snippet.code,
		fields: [
			{ name: 'id once installed', value: snippet.name },
			{ name: 'runtime', value: runtime === 'fwsc' ? 'FM-1 .fwsc (fm1-live / fm1-emu)' : 'VIBE FM (.wasm)' },
			...(fw.repo ? [{ name: 'repository', value: fw.repo }] : []),
			...(fw.version ? [{ name: 'version', value: fw.version }] : []),
			...(fw.author ? [{ name: 'author', value: fw.author }] : []),
			...(fw.license ? [{ name: 'license', value: fw.license }] : []),
			...(fw.editor ? [{ name: 'editor', value: fw.editor }] : []),
			{ name: fw.externalUrl ? 'get from' : 'from', value: fw.externalUrl ?? fw.url },
			...(fw.cheat ? [{ name: 'cheat sheet', value: fw.cheat }] : []),
		],
		url: fw.url,
		image: images[id],
	};
}

export function firmwareItems(
	installed: InstalledFirmware[],
	available: HubFirmware[] = [],
	engine: string[] = [],
	images: Record<string, string> = {},
	fm1Engine: string[] = [],
): CatalogItem[] {
	const byId = new Map<string, InstalledFirmware>();
	for (const fw of installed) {
		const known = byId.get(fw.id);
		if (!known || (known.from === 'cache' && fw.from !== 'cache') || (known.from === 'user' && fw.from === 'folder')) byId.set(fw.id, fw);
	}
	const own = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name)).map((fw) => installedItem(fw, engine, fm1Engine, images));
	const hardware = HARDWARE_FM1_PROFILES.map((profile) => hardwareItem(profile, images));
	const hub = [...available].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)).map((fw) => hubItem(fw, images));
	return [...own, ...hardware, ...hub];
}

/** Songs, audio and tutorial stages open when picked; everything else is typed at the cursor. */
export const opens = (item: CatalogItem): boolean => item.kind === 'song' || item.kind === 'render' || item.kind === 'tutorial';

/** What the build keeps of `@strudel/reference` for a function. See scripts/build.mjs. */
export interface FunctionDoc {
	name: string;
	synonyms?: string[];
	/** Plain text, the HTML of the reference taken out. */
	description: string;
	/** `range`: what a knob turns between, where a song or a snippet says it itself (songFunctions.ts). */
	params?: { name: string; type: string; description: string; range?: { min: number; max: number; def: number; step?: number } }[];
	example?: string;
	file?: string;
}

export function functionItem(doc: FunctionDoc): CatalogItem {
	const group = functionGroup(doc.file);
	return {
		id: `fn:${doc.name}`,
		kind: 'function',
		label: doc.name,
		detail: doc.synonyms?.length ? doc.synonyms.join(', ') : undefined,
		...(doc.synonyms?.length ? { names: doc.synonyms } : {}),
		category: 'functions',
		place: 'builtin',
		group,
		tags: [`Function/${group}`],
		text: [doc.name, ...(doc.synonyms ?? []), doc.description].join(' ').toLowerCase(),
		insert: doc.name,
		description: doc.description,
		code: doc.example,
		fields: doc.params?.map((param) => ({ name: param.name, value: [param.type, param.description].filter(Boolean).join(': ') })),
	};
}

/** The id of an item and of its other names, which may have colors and tags of their own from before. */
export const idsOf = (item: CatalogItem): string[] => (item.aliases ? [item.id, ...item.aliases] : [item.id]);

/** The tags of an item with the ones the user added. */
export function tagsOf(item: CatalogItem, user: UserIndex): string[] {
	const extra = idsOf(item).flatMap((id) => user.items[id]?.tags ?? []);
	return extra.length ? [...new Set([...item.tags, ...extra])] : item.tags;
}

export function colorsOf(item: CatalogItem, user: UserIndex): number[] {
	const colors = idsOf(item).flatMap((id) => user.items[id]?.colors ?? []);
	return item.aliases ? [...new Set(colors)].sort() : colors;
}

/** Sounds that need a note to make a sound: synths, soundfonts, wavetables, firmwares. */
const PITCHED = new Set(['synth', 'soundfont', 'wavetable', 'firmware']);

/**
 * What insert at the cursor types for a sound: the code that plays it, so a click on
 * insert gives a line that works. `name` is the bare name, which copy gives and which goes
 * in when the cursor is already inside a string.
 *   sample            s("bd"), s("bd:3")
 *   drum machine      s("bd").bank("RolandTR909")
 *   synth, soundfont  note("c3").s("sawtooth")
 */
export function soundCode(item: CatalogItem, index?: number): { code: string; name: string; short?: string; bank?: string } | undefined {
	if (item.kind !== 'sound' || !item.sound) return undefined;
	const variation = index === undefined ? undefined : (item.variations?.[index] ?? String(index));
	const name = variation === undefined ? item.sound : `${item.sound}:${variation}`;
	if (item.bank) {
		const short = variation === undefined ? item.label : `${item.label}:${variation}`;
		return { code: `s("${short}").bank("${item.bank}")`, name, short, bank: item.bank };
	}
	if (PITCHED.has(item.soundType ?? '')) return { code: `note("c3").s("${name}")`, name };
	return { code: `s("${name}")`, name };
}
