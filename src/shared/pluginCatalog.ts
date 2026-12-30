// The WebCLAP plugins the Library offers: the ones that come with this list, the ones a catalog in JSON adds, and their
// rows under Plugins. Read here from `unknown`, field by field: a catalog comes over the network.
import type { CatalogItem } from './catalog.ts';
import { isPluginId } from './masterChain.ts';
import { accessOf, type InstalledPlugin } from './plugins.ts';

/** Our own catalog. An entry in it replaces the one of the same id in PLUGINS. */
export const PLUGIN_CATALOG = 'https://plugins.strdltn.com/catalog.json';

export interface CatalogPlugin {
	id: string;
	name: string;
	vendor: string;
	version: string;
	license: string;
	description: string;
	features: string[];
	/** The .wasm file, https. */
	url: string;
	/** The SHA-256 of that file: another file is not installed. */
	sha256: string;
	homepage?: string;
	image?: string;
	/** Shown before the others. */
	featured?: boolean;
}

/** Known without a network. The address names one version, because the hash is of that one. */
export const PLUGINS: readonly CatalogPlugin[] = [
	{
		id: 'eu.alienmind.dawcamweb',
		name: 'DAWCamWeb',
		vendor: 'AlienMind',
		version: '0.1.0',
		license: 'MIT',
		description: 'Records your jam as a video: the screen, your camera in a corner and the sound of the song, in one MP4. A take can start and end with the song. Nothing is uploaded.',
		features: ['audio-effect', 'utility', 'webdaw:camera', 'webdaw:display-capture'],
		url: 'https://github.com/alienmind/DAWCamWeb/releases/download/v0.1.0/dawcamweb.wasm',
		sha256: '241b81b508ceed2709d6c07bfb9a84c347b81edd016524fd567e4e32c10fe0c6',
		homepage: 'https://github.com/alienmind/DAWCamWeb',
		image: 'https://raw.githubusercontent.com/alienmind/DAWCamWeb/v0.1.0/doc/dawcamweb.png',
		featured: true,
	},
];

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** An address of the catalog, which may be relative to it; only https. */
function address(value: unknown, base: string): string | undefined {
	const given = text(value);
	if (!given || !URL.canParse(given, base)) return undefined;
	const url = new URL(given, base);
	return url.protocol === 'https:' ? url.href : undefined;
}

function readEntry(value: unknown, base: string): CatalogPlugin | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const e = value as Record<string, unknown>;
	const id = text(e.id);
	const url = address(e.url, base);
	const sha256 = text(e.sha256)?.toLowerCase();
	if (!id || !isPluginId(id) || !url || !sha256 || !/^[0-9a-f]{64}$/.test(sha256)) return undefined;
	const homepage = address(e.homepage, base);
	const image = address(e.image, base);
	return {
		id,
		name: text(e.name) ?? id,
		vendor: text(e.vendor) ?? '',
		version: text(e.version) ?? '',
		license: text(e.license) ?? '',
		description: text(e.description) ?? '',
		features: Array.isArray(e.features) ? e.features.filter((feature) => typeof feature === 'string') : [],
		url,
		sha256,
		...(homepage ? { homepage } : {}),
		...(image ? { image } : {}),
		...(e.featured === true ? { featured: true } : {}),
	};
}

/** The plugins of a catalog, `{ "plugins": [...] }`. An entry without an id, an https address or a hash is left out. */
export function readPluginCatalog(json: unknown, base = PLUGIN_CATALOG): CatalogPlugin[] {
	const list = json && typeof json === 'object' ? (json as { plugins?: unknown }).plugins : undefined;
	return Array.isArray(list) ? list.map((entry) => readEntry(entry, base)).filter((entry) => entry !== undefined) : [];
}

/** Both lists, one entry per id: `more` wins. */
export const mergePlugins = (own: readonly CatalogPlugin[], more: readonly CatalogPlugin[]): CatalogPlugin[] => [...new Map([...own, ...more].map((plugin) => [plugin.id, plugin])).values()];

const KINDS: [feature: string, tag: string][] = [
	['instrument', 'Kind/Instrument'],
	['note-effect', 'Kind/Note effect'],
	['analyzer', 'Kind/Analyzer'],
	['audio-effect', 'Kind/Audio effect'],
];
const USES: Record<string, string> = { camera: 'camera', 'display-capture': 'screen' };

type Shown = Pick<CatalogPlugin, 'id' | 'name' | 'vendor' | 'version' | 'features'>;

function row(plugin: Shown, known: CatalogPlugin | undefined, images: Record<string, string>): CatalogItem {
	const id = `plugin:${plugin.id}`;
	const uses = accessOf(plugin.features).map((name) => USES[name] ?? name);
	const fields = { version: plugin.version, author: plugin.vendor, license: known?.license, uses: uses.join(', '), id: plugin.id, homepage: known?.homepage };
	return {
		id,
		kind: 'plugin',
		label: plugin.name,
		detail: [plugin.version && `v${plugin.version}`, plugin.vendor].filter(Boolean).join('  ') || undefined,
		category: 'webclap',
		place: 'packs',
		group: 'Available',
		groupRank: 1,
		featured: known?.featured,
		tags: ['Source/WebCLAP', ...KINDS.filter(([feature]) => plugin.features.includes(feature)).map(([, tag]) => tag), ...uses.map((name) => `Uses/${name}`), ...(plugin.vendor ? [`Maker/${plugin.vendor}`] : [])],
		text: [plugin.id, plugin.vendor, ...plugin.features, known?.license, known?.description, 'webclap clap plugin master effect'].join(' ').toLowerCase(),
		description: known?.description,
		fields: Object.entries(fields).flatMap(([name, value]) => (value ? [{ name, value }] : [])),
		image: images[id],
	};
}

/** The rows of Plugins > WebCLAP: the installed plugins, then the ones of the catalog that are not. */
export function pluginItems(installed: readonly InstalledPlugin[], catalog: readonly CatalogPlugin[], images: Record<string, string> = {}): CatalogItem[] {
	const own = installed.map((plugin): CatalogItem => {
		const known = catalog.find((entry) => entry.id === plugin.id);
		const item = row(plugin, known, images);
		const other = known && known.sha256 !== plugin.file ? [{ name: 'in the catalog', value: `v${known.version}, another build` }] : [];
		return { ...item, group: 'Installed', groupRank: 0, fields: [...(item.fields ?? []), { name: 'added from', value: plugin.from }, ...other] };
	});
	const others = catalog.filter((entry) => !installed.some((plugin) => plugin.id === entry.id));
	return [...own, ...others.map((entry): CatalogItem => ({ ...row(entry, entry, images), available: true, url: entry.url }))];
}
