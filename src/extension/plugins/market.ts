// The WebCLAP plugins in the Library: the installed ones, and the ones a user can install, from the list that comes with
// strdltn and from our catalog, read once a day.
import { disk, type Disposable, type Log, type Place } from '#host';
import { type CatalogPlugin, mergePlugins, PLUGIN_CATALOG, PLUGINS, readPluginCatalog } from '../../shared/pluginCatalog';
import type { BrowserView } from '../browser';
import { type FirmwarePreviews, previewKey } from '../previews';
import type { InstalledPlugin } from '../../shared/plugins';
import { pluginsFolder, type PluginLibrary } from './library';

const DAY_MS = 24 * 60 * 60 * 1000;
const FETCH_MS = 15_000;

export class PluginMarket implements Disposable {
	private catalog: CatalogPlugin[] = [...PLUGINS];
	private readonly file: Place;
	private readonly subscription: Disposable;
	private loading?: Promise<void>;

	constructor(
		private readonly parts: { output: Log; library: PluginLibrary; browser: BrowserView; previews: FirmwarePreviews },
	) {
		this.file = pluginsFolder().at('catalog.json');
		this.subscription = parts.library.onDidChange(() => this.push());
		this.push();
	}

	/** Plugins came into sight: the catalog is read, and the pictures. Once a session. */
	want(): Promise<void> {
		return (this.loading ??= this.load());
	}

	/** The plugin with this id, if it is one we can install. */
	async find(id: string): Promise<CatalogPlugin | undefined> {
		await this.want();
		return this.catalog.find((entry) => entry.id === id);
	}

	/** Downloads a plugin of the catalog; a file with another hash is refused. */
	async install(id: string): Promise<InstalledPlugin> {
		// The address of our own catalog, which a web page may read: the one of a release on GitHub it may not.
		const plugin = await this.find(id);
		if (!plugin) throw new Error(`${id} is not in the catalog`);
		return this.parts.library.addAddress(plugin.url, plugin.sha256);
	}

	dispose(): void {
		this.subscription.dispose();
	}

	private push(): void {
		this.parts.browser.setPlugins(this.parts.library.all(), this.catalog);
	}

	private async load(): Promise<void> {
		this.catalog = mergePlugins(PLUGINS, readPluginCatalog(await this.read()));
		this.push();
		void this.parts.previews.want(this.catalog.flatMap(({ id, image }) => (image ? [{ itemId: `plugin:${id}`, key: previewKey(`thumb:${image}`), imageUrl: image }] : [])));
	}

	/** The kept copy while it is a day old at most, or when there is no network. */
	private async read(): Promise<unknown> {
		const kept = await this.kept();
		if (kept && Date.now() - kept.readAt < DAY_MS) return kept.json;
		let json: unknown = kept?.json;
		try {
			const response = await fetch(PLUGIN_CATALOG, { headers: { 'User-Agent': 'strdltn (VS Code extension)' }, signal: AbortSignal.timeout(FETCH_MS) });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			json = await response.json();
		} catch (error) {
			this.parts.output.line(`plugins: the catalog was not read (${(error as Error).message}), the known list is shown`);
		}
		// A failure is kept for a day too: a start without the catalog's server does not ask at each start.
		await disk.makeFolder(this.file.folder);
		await disk.write(this.file, JSON.stringify({ readAt: Date.now(), json }));
		return json;
	}

	private async kept(): Promise<{ readAt: number; json?: unknown } | undefined> {
		try {
			const kept: unknown = JSON.parse(await disk.text(this.file));
			return typeof (kept as { readAt?: unknown } | null)?.readAt === 'number' ? (kept as { readAt: number; json?: unknown }) : undefined;
		} catch {
			// Not read yet, or a broken copy: both are read again.
			return undefined;
		}
	}
}
