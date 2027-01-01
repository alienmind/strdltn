// The songs and snippets that come with strdltn: rows of the Browser beside the user's own, without a file.
import { type CatalogItem, snippetItem } from './catalog.ts';
import { songFromLink } from './shareLink.ts';
import { parseSnippet, type SnippetInfo } from './snippet.ts';
import { snippetTags } from './tags.ts';

export interface BuiltIn {
	/** `source`: the address of its file, in the repository that also has its samples. */
	songs: { name: string; group: string; source: string; text: string }[];
	snippets: { name: string; text: string }[];
}

/** `dist/content.json`, written by scripts/content.mjs: a song is in it as the part of a shared link behind the address. */
export interface PackedContent {
	songs: { name: string; group: string; source: string; link: string }[];
	snippets: BuiltIn['snippets'];
}

/** A song whose link is damaged is left out, and `failed` hears its name. */
export function unpackContent({ songs, snippets }: PackedContent, failed: (name: string, error: Error) => void): BuiltIn {
	const unpacked = songs.flatMap(({ link, ...song }) => {
		try {
			return [{ ...song, text: songFromLink(link) ?? '' }];
		} catch (error) {
			failed(song.name, error as Error);
			return [];
		}
	});
	return { songs: unpacked, snippets };
}

/** Where the songs are kept, with their samples. */
export const SONGS_PAGE = 'https://github.com/alienmind/strdltn-demos';

export const NO_CONTENT: BuiltIn = { songs: [], snippets: [] };
/** The song the Welcome Screen plays and the first visit to the web editor opens. */
export const DEMO_SONG = 'on-my-way-to-hell';
/** The same song as clips and scenes: what a phone opens, where the clips are what fits best. */
export const DEMO_CLIPS = 'on-my-way-to-hell-session';

const START = 'built-in:';
export const songId = (name: string) => `${START}song:${name}`;
export const isBuiltIn = (id: string): boolean => id.startsWith(START);

const field = (info: SnippetInfo, name: string) => info.fields.find((entry) => entry.name === name)?.value;

function songRow({ name, group, source, text }: BuiltIn['songs'][number]): CatalogItem {
	const info = parseSnippet(name, text);
	const details = field(info, 'details') ?? '';
	const words = [name, info.title, group, details, field(info, 'by'), field(info, 'credits'), field(info, 'tags')];
	return {
		id: songId(name),
		kind: 'song',
		label: info.title,
		detail: field(info, 'tags'),
		category: 'songs',
		place: 'builtin',
		group,
		tags: snippetTags(info.fields, undefined),
		text: words.filter(Boolean).join(' ').toLowerCase(),
		description: details,
		fields: [...info.fields, { name: 'source', value: source }],
	};
}

/** A song that comes with strdltn, as a list names it. */
export interface ExampleSong {
	name: string;
	title: string;
	group: string;
	details: string;
}

export const builtInSongs = ({ songs }: BuiltIn): ExampleSong[] =>
	songs.map(({ name, group, text }) => {
		const info = parseSnippet(name, text);
		return { name, title: info.title, group, details: field(info, 'details') ?? '' };
	});

/** The text a built-in row stands for. */
export function builtInText({ songs, snippets }: BuiltIn, id: string): string | undefined {
	return songs.find(({ name }) => songId(name) === id)?.text ?? snippets.find(({ name }) => `${START}snippet:${name}` === id)?.text;
}

/**
 * The rows of what comes with strdltn. `own` are the paths of the user's songs and snippets: a project made from the
 * old template has the same files (`demo-sea-of-souls`, `02-acid-techno`), and each of them hides its built-in one.
 */
export function builtInItems({ songs, snippets }: BuiltIn, own: readonly string[]): CatalogItem[] {
	const files = new Set(own.map((path) => path.toLowerCase().split('/').at(-1)?.replace(/^(demo|\d+)-/, '')));
	const missing = ({ name }: { name: string }) => !files.has(`${name.split('/').at(-1)}.strudel`.toLowerCase());
	return [
		...songs.filter(missing).map(songRow),
		...snippets.filter(missing).map(({ name, text }): CatalogItem => ({ ...snippetItem(parseSnippet(name, text)), id: `${START}snippet:${name}`, place: 'builtin' })),
	];
}
