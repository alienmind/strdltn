import { desk, disk, type Disposable, home, type Log, notices, type Page, type Place, project, settings, songs, stores, tabs, type View, views } from '#host';
import type { MidiPorts } from '../shared/midi';
import type { BrowserFilterState, BrowserPage, FromBrowser, HotSwapState, ToBrowser } from '../shared/browser';
import {
	type CatalogItem,
	type FunctionDoc,
	firmwareItems,
	functionItem,
	knownCategory,
	midiItem,
	parentOf,
	readUserIndex,
	renderItem,
	snippetItem,
	songItem,
	soundItems,
	type UserIndex,
	writeUserIndex,
} from '../shared/catalog';
import { availableFirmware, HARDWARE_FM1_PROFILES, type HubFirmware, type InstalledFirmware } from '../shared/firmware';
import type { SoundInfo } from '../shared/protocol';
import { filterItems } from '../shared/search';
import { setSnippetTags } from '../shared/snippet';
import { indexTags, snippetWords } from '../shared/tagEdits';
import { NEW_TRACK, renamedFile, starterTrack, uniqueTrackName } from '../shared/songFiles';
import type { BuiltInContent } from './builtInContent';
import type { SongList } from './files';
import type { SnippetLibrary } from './snippets';
import type { ControlsState } from '../shared/controls';
import { type CatalogPlugin, pluginItems } from '../shared/pluginCatalog';
import type { InstalledPlugin } from '../shared/plugins';
import type { BrowserActions } from './browserActions';
import { DEFAULT_PREVIEW_BPM, firstVariation, previewCycleSeconds, type PreviewPlan, previewPlan } from '../shared/preview';
import { PREVIEWS, setPage } from './surface';
import { copyRow, firmwareRow, insertRow, insertSong, openRow, playRow, type RowHost, uninstallRow } from './browserRows';
import { ViewTogglesHost } from './viewToggles';
import { builtInItems, builtInText, isBuiltIn } from '../shared/builtIn';
import { DropRelay } from '../shared/dropRelay';

/** The file in the root of the project that keeps the colors, tags and saved searches. */
export const INDEX_FILE = 'strdltn.index.json';
const PREVIEW_KEY = 'strdltn.previewSounds';

const FILTER_KEY = 'strdltn.browserFilter';
/** The manual of the latest release, attached to every release by ci.yml (scripts/manual-pdf.mjs). */
const MANUAL_URL = 'https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf';
const NO_FILTER: BrowserFilterState = { category: 'all', query: '', chips: [] };

/**
 * The Browser: three views in the side bar, like the browser of Live. Library (sounds,
 * renders, MIDI ports, songs and snippets, with the one search field, the colors and the
 * Built-in button) and Reference (functions and the tutorial's stages) pick what is shown;
 * Results shows it, from both, in one list with chips and a details pane. A tree cannot
 * show colors, chips or a search field, so these replaced the old trees.
 *
 * All three are the same page. The host owns the data and the filter: it builds the items,
 * keeps the user's colors and tags in `strdltn.index.json`, keeps the filter for all
 * views, and does what a row asks (play, insert, open). A view that changes the filter
 * sends it here, and the host hands it to the others.
 */
export class BrowserView {
	private readonly views = new Map<BrowserPage, View>();
	/** The previews the pages played themselves, as they reported them. For the integration test. */
	readonly previews: string[] = [];
	/** What Results reported last. */
	private lastState?: Extract<FromBrowser, { type: 'state' }>;
	/** The filter of all views. Kept per workspace, so a reload shows the same. */
	private filter: BrowserFilterState;
	private sounds: SoundInfo[] = [];
	private firmware: InstalledFirmware[] = [];
	private hub: HubFirmware[] = [];
	private plugins: { installed: readonly InstalledPlugin[]; catalog: readonly CatalogPlugin[] } = { installed: [], catalog: [] };
	private images: Record<string, Place> = {};
	private functions: FunctionDoc[] = [];
	private items: CatalogItem[] = [];
	private user: UserIndex = readUserIndex(undefined);
	private preview: boolean;
	private pushTimer?: ReturnType<typeof setTimeout>;
	/** Listeners notified when catalog items or user tags change (e.g. Synths Gallery tab). */
	private readonly itemsListeners = new Set<() => void>();
	private readonly userListeners = new Set<(user: UserIndex) => void>();
	/** Last item dragged from the Browser, so cross-webview drops work even if Chromium strips custom MIME data. */
	private lastDrag?: { id: string; index?: number; trim?: string; at: number };
	/** Matches the end of a Browser drag with the pointer coming into a target: see src/shared/dropRelay.ts. */
	private readonly relay = new DropRelay();
	private readonly toggles = new ViewTogglesHost((message) => this.post(message, 'library'));
	/** What the actions of a row (browserRows.ts) read of this host. */
	private get rowHost(): RowHost {
		return {
			actions: this.actions,
			output: this.output,
			songText: (item) => this.songText(item),
			extensionUri: home.tool,
			item: (id) => this.item(id),
			page: (page) => this.views.get(page)?.page,
			sounds: () => this.sounds,
			controls: () => this.controls,
			post: (message, page) => this.post(message, page),
			open: (item) => this.open(item),
		};
	}


	constructor(
		private readonly files: { snippets: SnippetLibrary; songs: SongList; builtIn: BuiltInContent },
		private readonly output: Log,
		private readonly actions: BrowserActions,
	) {
		this.preview = stores.user.get(PREVIEW_KEY, true);
		const kept = { ...NO_FILTER, ...stores.project.get<Partial<BrowserFilterState>>(FILTER_KEY) };
		this.filter = { ...kept, category: knownCategory(kept.category) };
		this.snippets.onDidChange(() => this.rebuild());
		this.songs.onDidChange(() => this.rebuild());
	}

	private get snippets(): SnippetLibrary {
		return this.files.snippets;
	}
	private get songs(): SongList {
		return this.files.songs;
	}
	private get builtIn(): BuiltInContent {
		return this.files.builtIn;
	}

	/** Upstream's reference of every function, for the help under the pointer. */
	functionDocs(): readonly FunctionDoc[] {
		return this.functions;
	}

	async start(): Promise<void> {
		try {
			const file = home.tool.at('dist', 'functions.json');
			this.functions = JSON.parse(await disk.text(file));
		} catch (error) {
			this.output.line(`browser: the function list is missing (${(error as Error).message})`);
		}
		await this.loadUser();
		this.rebuild();
	}

	setSounds(sounds: SoundInfo[]): void {
		this.sounds = sounds;
		this.rebuild();
	}

	/** The stages of the tutorial game, with the stars won, for Reference > Tutorial. */
	private tutorial: CatalogItem[] = [];
	setTutorial(items: CatalogItem[]): void {
		this.tutorial = items;
		this.rebuild();
	}

	/** The firmwares on disk, from FirmwareLibrary. */
	setFirmware(installed: InstalledFirmware[], hub: HubFirmware[], images: Record<string, Place>): void {
		this.firmware = installed;
		this.hub = hub;
		this.images = images;
		this.rebuild();
	}

	/** The WebCLAP plugins on this computer and the ones of the catalog, from PluginMarket. */
	setPlugins(installed: readonly InstalledPlugin[], catalog: readonly CatalogPlugin[]): void {
		this.plugins = { installed, catalog };
		this.rebuild();
	}

	/** The pictures live in the extension's global storage: the pages may load from there. */
	private get imageRoot(): Place {
		return home.kept.at('firmware');
	}

	allSounds(): SoundInfo[] {
		return this.sounds;
	}

	/** The Browser's view is in sight for the first time. `id` is always `library` now: its three panes are one page. */
	fill(view: View, id: BrowserPage): void {
		this.views.set(id, view);
		// The page plays previews itself: sample files, superdough synths/soundfonts and VIBE FM-1 worklets.
		setPage(view.page, { name: 'browser', reads: [...project.folders.map((folder) => folder.place), this.imageRoot], policy: PREVIEWS });
		view.page.hear((message: FromBrowser) => void this.handle(message, id));
		view.onClose(() => this.views.get(id) === view && this.views.delete(id));
		view.onSight(() => view.visible && this.controls && void view.page.post({ type: 'controls', state: this.controls } satisfies ToBrowser));
	}

	/** Puts the cursor in the search field, opening the side bar first. */
	async focusSearch(): Promise<void> {
		await views.reveal('strdltn.browser');
		this.post({ type: 'focusSearch' }, 'library');
	}

	/** Sets what the Browser shows, as a click in a tree would: Contents shows it. For the integration test. */
	show(filter: Partial<BrowserFilterState>): void {
		this.setFilter({ ...this.filter, ...filter }, undefined, true);
	}

	/** Opens and folds panes and selects a row, as the hand would. For the pictures of the manual. */
	stage(message: Omit<Extract<ToBrowser, { type: 'stage' }>, 'type'>): void {
		this.post({ type: 'stage', ...message });
	}

	/** What Results reported last: the filter, and how many results and rows it shows. */
	state(): Extract<FromBrowser, { type: 'state' }> | undefined {
		return this.lastState;
	}

	/** The items a filter gives, worked out here with the same functions the webview uses. */
	find(filter: Partial<BrowserFilterState>): CatalogItem[] {
		return filterItems(this.items, { query: '', category: 'all', chips: [], ...filter }, this.user);
	}

	all(): CatalogItem[] {
		return this.items;
	}

	/** Subscribes to catalog item rebuilds (used by the Full-Screen Synths Gallery tab). */
	onDidChangeItems(listener: () => void): Disposable {
		this.itemsListeners.add(listener);
		return { dispose: () => this.itemsListeners.delete(listener) };
	}

	/** Subscribes to user index updates (colors, tags, saved searches). */
	onDidChangeUser(listener: (user: UserIndex) => void): Disposable {
		this.userListeners.add(listener);
		return { dispose: () => this.userListeners.delete(listener) };
	}

	/** Current user index snapshot. */
	userIndex(): UserIndex {
		return this.user;
	}

	/** Returns all catalog items with firmware preview image URIs for another page (e.g. Synths Gallery). */
	itemsFor(page: Page): CatalogItem[] {
		const mapped = Object.fromEntries(Object.entries(this.images).map(([id, uri]) => [id, page.address(uri)]));
		return this.items.map((item) => {
			if (item.kind !== 'firmware') return item;
			const id = item.id.slice('firmware:'.length);
			return mapped[id] ? { ...item, image: mapped[id] } : item;
		});
	}

	/** Plays an item preview for another page (Synths Gallery): the plan when that page plays it itself. */
	async playFor(id: string, page: Page, index?: number): Promise<PreviewPlan | undefined> {
		const item = this.item(id);
		if (!item?.sound) return undefined;
		const variation = index ?? item.index ?? firstVariation(item.urls);
		const bpm = this.controls?.tempo?.bpm ?? DEFAULT_PREVIEW_BPM;
		const duration = previewCycleSeconds({ bpm });
		if (item.kind === 'firmware' && item.runtime === 'hardware') {
			const fwId = item.id.slice('firmware:'.length);
			const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === fwId);
			const sent = await this.actions.previewMidi(profile?.defaultPort ?? 'FM-1', Math.round(duration * 1000));
			if (sent) this.output.line(`browser: preview ${item.label} -> MIDI ${sent}`);
			else void notices.hint(`strdltn: connect ${profile?.defaultPort ?? 'M-VAVE FM-1'} over MIDI to preview ${item.label}`, 4000);
			return undefined;
		}
		if (this.actions.playing()) {
			if (item.kind !== 'firmware' || item.index !== undefined) {
				this.actions.preview(item.sound, variation);
				return undefined;
			}
		}
		if (item.kind === 'firmware') {
			const fwId = item.id.slice('firmware:'.length);
			const file = await this.actions.firmwareFile(fwId);
			if (!file) return undefined;
			if (item.runtime === 'fwsc') {
				const emu = await this.actions.emuWasmFile();
				if (!emu) return undefined;
				const workletUrl = page.address(home.tool.at('dist', 'fm1-worklet.js'));
				return { kind: 'fm1', id: fwId, url: page.address(file), emuUrl: page.address(emu), workletUrl, bpm, duration };
			}
			const workletUrl = page.address(home.tool.at('dist', 'vibe-worklet.js'));
			return { kind: 'firmware', id: fwId, url: page.address(file), workletUrl, bpm, duration };
		}
		const plan = previewPlan(this.sounds.find((sound) => sound.name === item.sound), variation);
		if (plan) return { ...plan, duration };
		this.actions.preview(item.sound, variation);
		return undefined;
	}

	/** Stops any standalone preview playing in the Browser view. */
	stopPreview(): void {
		this.post({ type: 'stopPreview' });
	}

	/** Updates which firmwares are currently running in native `fm1-live`. */
	setNativeRunning(ids: string[]): void {
		this.post({ type: 'nativeRunning', ids });
	}

	/** Toggles experimental hardware flashing buttons in the Browser UI. */
	setFlashEnabled(on: boolean): void {
		this.post({ type: 'flashEnabled', on });
	}

	/** Resolves a dropped item by its MIME id, falling back to the last Browser drag within 15 seconds. */
	resolveDrop(id?: string, index?: number): { item: CatalogItem; index?: number; trim?: string } | undefined {
		const drag = this.lastDrag;
		if (!id && !(drag && Date.now() - drag.at < 15000)) return undefined;
		this.lastDrag = undefined;
		const item = this.item(id ?? drag!.id);
		if (!item) return undefined;
		return id ? { item, index, trim: drag?.id === id ? drag.trim : undefined } : { item, index: drag!.index, trim: drag!.trim };
	}

	/** The pointer came into a drop target (the Strudel editor, the Mixer's strips). `drop` does the drop there, if this ends a Browser drag. */
	pointerEntered(drop: () => void): void {
		if (!this.lastDrag) return this.relay.cancel();
		this.relay.enter(drop);
	}

	async refresh(): Promise<void> {
		await Promise.all([this.snippets.refresh(), this.songs.refresh(), this.loadUser()]);
		this.rebuild();
	}

	private rebuild(): void {
		const snippetItems = this.snippets.all().map((snippet) => snippetItem(snippet, project.label(snippet.uri)));
		const renders = this.songs.renders().map((audio) => renderItem(audio.path, audio.song));
		const midi = [...this.midiPorts.outputs.map((name) => midiItem(name, 'out')), ...this.midiPorts.inputs.map((name) => midiItem(name, 'in'))];
		// The engine's order of its firmwares: a row plays by its position, as `vibefm1:3` or `fm1:0` does.
		const engine = this.sounds.find((sound) => sound.name === 'vibefm1')?.variations ?? [];
		const fm1Engine = this.sounds.find((sound) => sound.name === 'fm1')?.variations ?? [];
		// A page's address is the same for every view of the Browser; without a view yet there are no pictures to show.
		const page = [...this.views.values()][0]?.page;
		const images = page ? Object.fromEntries(Object.entries(this.images).map(([id, uri]) => [id, page.address(uri)])) : {};
		this.items = [...soundItems(this.sounds), ...firmwareItems(this.firmware, availableFirmware(this.hub, this.firmware), engine, images, fm1Engine), ...pluginItems(this.plugins.installed, this.plugins.catalog, images), ...snippetItems, ...this.songs.all().map(songItem), ...builtInItems(this.builtIn.content, [...this.songs.all(), ...this.snippets.all().map(({ uri }) => uri.path)]), ...renders, ...midi, ...this.functions.map(functionItem), ...this.tutorial];
		// A pack loads hundreds of sounds one by one, and each change would send 2000 items.
		clearTimeout(this.pushTimer);
		this.pushTimer = setTimeout(() => {
			this.post({ type: 'items', items: this.items });
			for (const listener of this.itemsListeners) listener();
		}, 150);
	}

	/** The MIDI ports of the machine, from the MIDI bridge. Empty in a Codespace, where the host cannot see them. */
	private midiPorts: MidiPorts = { outputs: [], inputs: [] };

	setMidiPorts(ports: MidiPorts): void {
		this.midiPorts = ports;
		this.rebuild();
	}

	/** What Music Controls show, kept for a Library page that starts later. */
	private controls?: ControlsState;

	/** Music Controls are posted only to a Library in sight; the last state comes when it shows again. */
	setControls(state: ControlsState): void {
		this.controls = state;
		const view = this.views.get('library');
		if (view?.visible) void view.page.post({ type: 'controls', state } satisfies ToBrowser);
	}

	/**
	 * The filter changed: kept for the next start, and sent to the page unless it came from there. `show` opens Contents
	 * alone, as a click in a tree does; the page does that itself for its own clicks.
	 */
	private setFilter(filter: BrowserFilterState, from?: BrowserPage, show = false): void {
		this.filter = filter;
		if (filter.category === 'plugins' || parentOf(filter.category) === 'plugins') this.actions.wantFirmware();
		void stores.project.set(FILTER_KEY, filter);
		for (const [page, view] of this.views) if (page !== from) void view.page.post({ type: 'filter', filter, show } satisfies ToBrowser);
	}

	/** To one view, or to all when no view is named. */
	private post(message: ToBrowser, page?: BrowserPage): void {
		for (const [id, view] of this.views) if (!page || id === page) void view.page.post(message);
	}

	private item(id: string): CatalogItem | undefined {
		return this.items.find((item) => item.id === id);
	}

	/** What a message of the webview asks. Public for the integration test, which cannot click in a webview. */
	async handle(message: FromBrowser, page: BrowserPage = 'library'): Promise<void> {
		const rows = this.rowHost;
		switch (message.type) {
			case 'ready':
				return this.pageReady(page);
			case 'play':
				return playRow(rows, message, page);
			case 'insert':
				return insertRow(rows, message);
			case 'insertText':
				return this.actions.insert(message.text);
			case 'install':
			case 'screen':
			case 'openEditor':
			case 'runNative':
			case 'flashHardware':
				return firmwareRow(rows, message.type, message.id);
			case 'uninstall':
				return uninstallRow(rows, message.id);
			case 'copyToProject':
				return this.actions.copyFirmwareToProject(message.id.slice('firmware:'.length));
			case 'addPlugin':
				return this.actions.addPlugin();
			case 'installAll':
				if (message.ids.length) await this.actions.installAll(message.ids);
				return;
			case 'manageRepos':
				return this.actions.manageRepos();
			case 'insertSong':
				return insertSong(rows, message.id);
			case 'copy':
				return copyRow(rows, message.id, message.index);
			case 'open':
				return openRow(rows, message.id);
			case 'setToggle':
				return this.toggles.set(message.setting, message.on);
			default:
				return this.handleUser(message, page);
		}
	}

	/** A view is ready: it gets the items, the user's colors and tags, the filter and Music Controls. */
	private pageReady(page: BrowserPage): void {
		// The first view: the pictures get their webview URLs now.
		if (Object.keys(this.images).length && !this.items.some((item) => item.image)) this.rebuild();
		// Pre-load the FM-1 catalog and lightweight (~2-7 KB) screen thumbnails right away so
		// previews are ready even before firmwares are downloaded.
		this.actions.wantFirmware();
		const flashEnabled = settings.get<boolean>('strdltn.experimental.fm1Flash', false);
		this.post({ type: 'init', page, items: this.items, user: this.user, preview: this.preview, filter: this.filter, flashEnabled }, page);
		if (page === 'library' && this.controls) this.post({ type: 'controls', state: this.controls }, page);
		if (page === 'library') this.toggles.send();
	}

	/** The user's colors, tags, searches and filter, and Music Controls. */
	private async handleUser(message: FromBrowser, page: BrowserPage): Promise<void> {
		switch (message.type) {
			case 'color':
				for (const id of message.ids) {
					const entry = (this.user.items[id] ??= {});
					const colors = new Set(entry.colors ?? []);
					if (message.color === 0) colors.clear();
					else if (message.on) colors.add(message.color);
					else colors.delete(message.color);
					entry.colors = [...colors].sort();
				}
				return this.saveUser();
			case 'tags':
				return this.setTags(message.ids, message.add, message.remove);
			case 'renameColor':
				{
					const old = this.user.colorNames[message.color - 1];
					if (old !== undefined) this.user.colorNames[message.color - 1] = message.name.trim() || old;
				}
				return this.saveUser();
			case 'saveSearch':
				this.user.searches = [...this.user.searches.filter((s) => s.name !== message.search.name), message.search];
				return this.saveUser();
			case 'deleteSearch':
				this.user.searches = this.user.searches.filter((s) => s.name !== message.name);
				return this.saveUser();
			case 'setPreview':
				this.preview = message.on;
				await stores.user.set(PREVIEW_KEY, message.on);
				return this.post({ type: 'preview', on: message.on });
			case 'state':
				this.lastState = message;
				return;
			case 'filter':
				return this.setFilter(message.filter, page);
			case 'focusSearch':
				return this.focusSearch();
			case 'transport':
			case 'tempo':
			case 'midiMap':
			case 'midiMapMenu':
			case 'overdub':
			case 'recordInput':
			case 'automation':
			case 'songScale':
			case 'length':
			case 'quantize':
				return this.actions.control(message);
			case 'dragItem':
				this.lastDrag = { id: message.id, index: message.index, trim: message.trim, at: Date.now() };
				this.relay.start();
				return;
			case 'dragEnd':
				// Let go inside the Browser: nothing is dropped, and nothing may be later.
				if (!message.outside) this.lastDrag = undefined;
				this.relay.end(message.outside);
				return;
			default:
				return this.handleView(message);
		}
	}

	/** The rest: the manual, the gallery, the hot-swap, the files of the songs, the page's log. */
	private async handleView(message: FromBrowser): Promise<void> {
		switch (message.type) {
			case 'openManual':
				return void desk.browse(MANUAL_URL);
			case 'openGallery':
				return this.actions.openGallery?.(message.tab);
			case 'hotSwap':
			case 'hotSwapStep':
			case 'hotSwapPick':
			case 'hotSwapEnd':
				return this.actions.hotSwap?.(message);
			case 'newTrack':
				return void (await this.newTrack(message.group));
			case 'rename': {
				const result = await this.renameFile(message.id, message.name);
				if ('error' in result) void notices.fail(`strdltn: ${result.error}`);
				return;
			}
			case 'delete':
				return void (await this.deleteFile(message.id, true));
			case 'reveal': {
				const uri = this.fileOf(message.id);
				if (uri) await desk.showFile(uri, { outside: message.os });
				return;
			}
			case 'copyPath': {
				const uri = this.fileOf(message.id);
				if (uri) await desk.copy(uri.onThisDisk ? uri.disk : uri.key);
				return;
			}
			case 'log':
				this.output.line(`browser: ${message.message}`);
				if (message.message.startsWith('preview:')) this.previews.push(message.message);
				return;
		}
	}

	/** The hot-swap is locked or ended: Contents shows its list, and the Browser comes to the front with the keys in it. */
	async setHotSwap(swap: HotSwapState | undefined): Promise<void> {
		if (swap && !this.hotSwapShown) await views.reveal('strdltn.browser').then(undefined, () => undefined);
		this.hotSwapShown = !!swap;
		this.post({ type: 'hotSwap', swap }, 'library');
	}

	private hotSwapShown = false;

	/** The file of a song or snippet row. */
	fileOf(id: string): Place | undefined {
		const item = this.item(id);
		if (item?.kind === 'song' && item.path) return this.songs.uri(item.path);
		if (id.startsWith('snippet:')) return this.snippets.find(id.slice('snippet:'.length))?.uri;
		return undefined;
	}

	/**
	 * `+` of Songs (`strdltn.newTrack`): `New Track.strudel` (or `New Track 2.strudel`...) with a starter beat, in the
	 * folder of `group` (the one picked in the Songs tree), else the workspace root. It opens in the Strudel editor, and
	 * the Browser shows it in Songs with its name ready to be typed over. Without a folder to write in it has no file yet.
	 */
	async newTrack(group?: string, rename = true): Promise<{ uri: Place; path?: string; id?: string } | undefined> {
		const picked = group ?? (this.filter.category === 'songs' ? this.filter.group : undefined);
		const folder = this.songs.folderOf(picked);
		if (!folder) {
			const song = await songs.create(starterTrack(NEW_TRACK));
			await tabs.show(song.place, 'song');
			return { uri: song.place };
		}
		const name = uniqueTrackName(((await disk.list(folder)) ?? []).map((entry) => entry.name));
		const uri = folder.at(name);
		await disk.write(uri, starterTrack(name.slice(0, -'.strudel'.length) || NEW_TRACK));
		await this.songs.refresh();
		this.rebuild();
		const path = this.songs.pathOf(uri);
		const id = path && `song:${path}`;
		await tabs.show(uri, 'song');
		if (path) {
			const cut = path.lastIndexOf('/');
			this.show({ category: 'songs', group: cut >= 0 ? path.slice(0, cut) : '.', query: '', chips: [] });
			if (rename && id) {
				await views.reveal('strdltn.browser').then(undefined, () => undefined);
				// After the items reach the page (they go 150 ms after a rebuild), or the row is not there yet.
				setTimeout(() => this.post({ type: 'rename', id }, 'library'), 400);
			}
		}
		this.output.line(`browser: new track ${project.label(uri)}`);
		return { uri, path, id };
	}

	/**
	 * Renames a song or snippet file (F2 in the Browser): `typed` with `.strudel` kept, in the same folder. A
	 * WorkspaceEdit.renameFile, so VS Code moves open editors with it.
	 */
	async renameFile(id: string, typed: string): Promise<{ uri: Place; path?: string } | { error: string }> {
		const uri = this.fileOf(id);
		if (!uri) return { error: 'that row is not a song or a snippet file.' };
		const result = renamedFile(typed);
		if ('error' in result) return result;
		const target = uri.at('..', result.name);
		if (target.key === uri.key) return { uri, path: this.songs.pathOf(uri) };
		// Windows does not tell names apart by case: renaming "a" to "A" is a rename, not a clash.
		const caseOnly = target.path.toLowerCase() === uri.path.toLowerCase();
		const exists = !!(await disk.facts(target));
		if (!caseOnly && exists) return { error: `${result.name} is there already.` };
		if (!(await songs.rename(uri, target))) return { error: `VS Code did not rename ${uri.path.split('/').pop()}.` };
		await Promise.all([this.songs.refresh(), this.snippets.refresh()]);
		this.rebuild();
		this.output.line(`browser: renamed ${project.label(uri)} to ${result.name}`);
		return { uri: target, path: this.songs.pathOf(target) };
	}

	/**
	 * Deletes a song or snippet file: asks first (unless `ask` is false, for the integration test), stops the song when
	 * it plays, closes its tabs that have no unsaved changes, and moves the file to the trash. Where there is no trash
	 * (a remote), it asks again before deleting for good.
	 */
	async deleteFile(id: string, ask: boolean): Promise<boolean> {
		const uri = this.fileOf(id);
		if (!uri) return false;
		const name = uri.path.split('/').pop();
		if (ask) {
			const answer = await notices.confirm({ text: `Delete ${name}?`, detail: 'It moves to the trash. A song that plays stops first.', warning: true }, 'Move to Trash');
			if (answer !== 'Move to Trash') return false;
		}
		this.actions.stopSong?.(uri);
		await Promise.all(tabs.all.filter((tab) => tab.place?.same(uri) && !tab.unsaved).map((tab) => tab.close()));
		try {
			await disk.remove(uri, { trash: true });
		} catch (error) {
			if (ask) {
				const answer = await notices.confirm({ text: `${name} could not go to the trash (${(error as Error).message}). Delete it for good?`, warning: true }, 'Delete');
				if (answer !== 'Delete') return false;
			}
			await disk.remove(uri);
		}
		await Promise.all([this.songs.refresh(), this.snippets.refresh()]);
		this.rebuild();
		this.output.line(`browser: deleted ${project.label(uri)}`);
		return true;
	}

	/** The code of a song's row, from its file or from what comes with strdltn. */
	private async songText({ id, path }: CatalogItem): Promise<string | undefined> {
		if (isBuiltIn(id)) return builtInText(this.builtIn.content, id);
		const uri = path && this.songs.uri(path);
		return uri ? disk.text(uri) : undefined;
	}

	private async open(item: CatalogItem): Promise<void> {
		if (isBuiltIn(item.id)) return void (await this.builtIn.open(item.id));
		// A render opens in VS Code's own media preview, which plays .wav and .mp3. A song or a snippet opens in the
		// Strudel editor by name, not in the one VS Code would choose, which follows `workbench.editorAssociations`. The header of a snippet shows in the Strudel editor too, so its tags can be edited there.
		if (item.kind === 'render') {
			const uri = item.path && this.songs.uri(item.path);
			if (uri) await tabs.show(uri);
			return;
		}
		if (item.kind === 'tutorial') return this.actions.openTutorial?.(item.id.slice('tutorial:'.length));
		const uri =
			item.kind === 'song' ? item.path && this.songs.uri(item.path) : item.kind === 'snippet' ? this.snippets.find(item.id.slice('snippet:'.length))?.uri : undefined;
		if (uri) await tabs.show(uri, 'song');
	}

	/**
	 * Tags of a snippet go into its own header (`// @tags ...`), so they travel with the
	 * file. Tags of anything else go into the project file. Only free tags (`Tag/...`) can be
	 * set on a snippet this way; the others stay in the project file too.
	 */
	private async setTags(ids: string[], add: string[], remove: string[]): Promise<void> {
		let editsFiles = false;
		for (const id of ids) {
			const item = this.item(id);
			const snippet = item?.kind === 'snippet' ? this.snippets.find(id.slice('snippet:'.length)) : undefined;
			if (snippet && item) {
				const file = await songs.read(snippet.uri);
				const { text } = file;
				const tagged = setSnippetTags(text, snippetWords(item.tags, add, remove));
				if (tagged !== text) {
					await file.edit([{ from: 0, to: text.length, insert: tagged }]);
					await file.save();
					editsFiles = true;
				}
			}
			const entry = (this.user.items[id] ??= {});
			entry.tags = indexTags(entry.tags, add, remove, !!snippet);
		}
		if (editsFiles) {
			await this.snippets.refresh();
		}
		await this.saveUser();
	}

	/** The project file sits in the first workspace folder. Without a folder, VS Code keeps it for the window. */
	private indexUri(): Place | undefined {
		const folder = project.folders[0];
		return folder && folder.place.at(INDEX_FILE);
	}

	private async loadUser(): Promise<void> {
		const uri = this.indexUri();
		try {
			// No file yet is normal.
			const json = !uri ? stores.project.get(INDEX_FILE) : (await disk.facts(uri)) ? JSON.parse(await disk.text(uri)) : undefined;
			this.user = readUserIndex(json);
		} catch (error) {
			// A broken file is said once, and left as it is until the next save.
			this.output.line(`browser: ${INDEX_FILE} could not be read: ${(error as Error).message}`);
			this.user = readUserIndex(undefined);
		}
		this.post({ type: 'user', user: this.user });
		for (const listener of this.userListeners) listener(this.user);
	}

	private async saveUser(): Promise<void> {
		this.post({ type: 'user', user: this.user });
		for (const listener of this.userListeners) listener(this.user);
		const uri = this.indexUri();
		if (!uri) return void (await stores.project.set(INDEX_FILE, JSON.parse(writeUserIndex(this.user))));
		await disk.write(uri, writeUserIndex(this.user));
	}
}
