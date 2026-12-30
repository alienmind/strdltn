// The window of the web editor: its tabs, the views at the side and below, and which of them can be seen. The page draws
// them; what is open and in front is decided here.
import type { Place } from '../model/place';
import { type Disposable, disposable, Signal } from '../model/signal';
import type { Song } from '../model/song';
import type { PageTab, View } from '../model/views';
import { documents } from './documents';
import { DRAFTS, files } from './files';
import { MountedPage, PageShare, SongPage } from './pages';
import { notices } from './notices';
import { here } from './project';
import type { TabInfo } from './protocol';
import { post } from './shell';
import { opened } from './store';

const SONG = 'strdltn.editor';
export const OPEN_TABS = 'tabs';
const TEXT_FILE = /\.(md|json|txt|code-profile|code-workspace|gitignore|gitattributes|sh|js|ts|csv|log)$/i;

let made = 0;

/** What a tab is: a song in the Strudel editor, a file that is only shown, or a page of the tool. */
interface Sort {
	kind: TabInfo['kind'];
	place?: Place;
	/** The name of the sort of page, for the `when` rules of package.json. */
	view?: string;
}

export class OpenTab {
	readonly id = ++made;
	shown?: ShownTab;

	constructor(
		readonly sort: Sort,
		public title: string,
	) {}

	get place(): Place | undefined {
		return this.sort.place;
	}

	get unsaved(): boolean {
		return !!this.place?.path.startsWith(`${DRAFTS}/`);
	}

	info(): TabInfo {
		const { kind, place, view } = this.sort;
		return { id: this.id, title: this.title, kind, ...(this.unsaved ? { unsaved: true } : place ? { path: files.shown(place.path) } : {}), ...(view ? { viewType: view } : {}), ...(this.shown ? { webview: this.shown.page.id } : {}) };
	}
}

/** A tab with a page of the tool: a song, the gallery, the Welcome Screen. */
class ShownTab implements PageTab {
	private closed = false;
	readonly sight = new Signal<void>();
	private readonly gone = new Signal<void>();
	readonly onSight = this.sight.on;
	readonly onClose = this.gone.on;

	constructor(
		private readonly owner: Window,
		private readonly tab: OpenTab,
		readonly page: MountedPage,
	) {}

	get title(): string {
		return this.tab.title;
	}
	set title(title: string) {
		this.tab.title = title;
		this.owner.send();
	}
	get active(): boolean {
		return this.owner.active === this.tab;
	}
	get visible(): boolean {
		return this.active;
	}
	reveal(): void {
		if (!this.closed) this.owner.show(this.tab);
	}
	close(): void {
		if (this.closed) return;
		this.closed = true;
		this.owner.remove(this.tab);
		this.gone.fire();
		this.page.close();
	}
}

/** A view at the side or below. It is made when it is first seen, and then stays. */
class SideView implements View {
	visible = true;
	private readonly sight = new Signal<void>();
	readonly onSight = this.sight.on;
	readonly onClose = new Signal<void>().on;
	readonly page: MountedPage;

	constructor(private readonly id: string) {
		this.page = new MountedPage('view', id);
	}

	reveal(): void {
		post({ type: 'reveal', view: this.id, focus: false });
	}

	setVisible(visible: boolean): void {
		if (this.visible === visible) return;
		this.visible = visible;
		this.sight.fire();
	}
}

export class Window {
	readonly tabs: OpenTab[] = [];
	active: OpenTab | undefined;
	private readonly changed = new Signal<void>();
	/** A tab came, went or got to the front. */
	readonly onChange = this.changed.on;
	private readonly makers = new Map<string, (view: View) => void>();
	private readonly views = new Map<string, SideView>();
	private editor: ((song: Song, tab: PageTab) => void) | undefined;
	private songs: SongPage | undefined;
	private restoring = false;

	constructor() {
		documents.onMove(({ from, to }) => void this.moved(from.path, to.path));
	}

	// ---- tabs

	private find(place: Place): OpenTab | undefined {
		return this.tabs.find((tab) => tab.place?.same(place));
	}

	/** Opens a file: a song in the Strudel editor, anything else to look at. */
	async open(place: Place): Promise<void> {
		const known = this.find(place);
		if (known) this.show(known);
		else if (place.name.endsWith('.strudel')) await this.openSong(place);
		else await this.openFile(place);
	}

	private async openSong(place: Place): Promise<void> {
		const song = await documents.read(place);
		// Asked for twice while it was read: one tab.
		const known = this.find(place);
		if (known) return this.show(known);
		this.songs ??= new SongPage();
		const tab = new OpenTab({ kind: 'song', place, view: SONG }, place.name);
		const page = new PageShare(this.songs, () => this.show(tab));
		tab.shown = new ShownTab(this, tab, page);
		this.add(tab);
		this.editor?.(song, tab.shown);
		if (this.active === tab && !this.restoring) this.songs.give(page);
		this.say();
	}

	private async openFile(place: Place): Promise<void> {
		const isText = TEXT_FILE.test(place.path) || !/\.\w+$/.test(place.path);
		const content = isText ? { text: new TextDecoder().decode(await files.read(place.path)) } : { url: files.address(place.path) };
		const tab = new OpenTab({ kind: 'file', place }, place.name);
		this.add(tab);
		post({ type: 'shown', tab: tab.id, content });
	}

	openPage(view: string, title: string): PageTab {
		const tab = new OpenTab({ kind: 'panel', view }, title);
		tab.shown = new ShownTab(this, tab, new MountedPage('panel', view));
		this.add(tab);
		return tab.shown;
	}

	private add(tab: OpenTab): void {
		this.tabs.splice(this.active ? this.tabs.indexOf(this.active) + 1 : this.tabs.length, 0, tab);
		const before = this.active;
		this.active = tab;
		before?.shown?.sight.fire();
		this.say();
	}

	show(tab: OpenTab): void {
		if (this.active === tab || !this.tabs.includes(tab)) return;
		const before = this.active;
		this.active = tab;
		if (!this.restoring) this.givePage(tab);
		for (const one of [before, tab]) one?.shown?.sight.fire();
		this.say();
	}

	private givePage(tab: OpenTab | undefined): void {
		if (tab?.shown?.page instanceof PageShare) this.songs?.give(tab.shown.page);
	}

	/** The user closes a tab: a song that is only here is offered to be saved. */
	async leave(tab: OpenTab): Promise<void> {
		const song = tab.unsaved && tab.place ? documents.at(tab.place) : undefined;
		if (song && (await documents.edited(song))) {
			const answer = await notices.confirm({ text: `Save ${song.name}?`, detail: 'It is not in your files. Without saving, your changes are gone.' }, 'Save', 'Do not save');
			if (!answer || (answer === 'Save' && !(await documents.saveAs(song, song.name)))) return;
			// Saved: its tab went on with the file, and stays open for one more look.
			if (answer === 'Save') return;
		}
		// Before the draft goes, so that no late write brings it back.
		await song?.save();
		this.close(tab);
		if (song) await documents.forget(song.place);
	}

	close(tab: OpenTab): void {
		if (tab.shown) tab.shown.close();
		else this.remove(tab);
	}

	/** Closes what is open of a file or a folder. */
	closeBelow(place: Place): void {
		for (const tab of [...this.tabs]) if (tab.place && (tab.place.same(place) || place.below(tab.place))) this.close(tab);
	}

	remove(tab: OpenTab): void {
		const at = this.tabs.indexOf(tab);
		if (at < 0) return;
		this.tabs.splice(at, 1);
		const next = this.tabs[at] ?? this.tabs[at - 1];
		if (this.active === tab) {
			this.active = undefined;
			if (next) this.show(next);
		}
		this.say();
		const { place } = tab;
		// After the tab's own end, which still reads the song.
		if (place) queueMicrotask(() => documents.close(place));
	}

	private async moved(from: string, to: string): Promise<void> {
		const after = (path: string) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : undefined);
		const front = this.active;
		for (const tab of [...this.tabs]) {
			const path = tab.place && after(tab.place.path);
			if (!path) continue;
			this.close(tab);
			await this.open(here(path));
		}
		for (const { place } of documents.open) if (after(place.path)) documents.close(place);
		if (front && this.tabs.includes(front)) this.show(front);
	}

	private say(): void {
		this.send();
		this.changed.fire();
	}

	send(): void {
		const { active } = this;
		post({ type: 'tabs', tabs: this.tabs.map((tab) => tab.info()), ...(active ? { active: active.id } : {}) });
		// The names VS Code gives them: the `when` rules of package.json are read by both.
		const context = (key: string, value: string | undefined) => post({ type: 'context', key, value: value ?? '' });
		context('activeCustomEditorId', active?.sort.kind === 'song' ? active.sort.view : '');
		context('activeWebviewPanelId', active?.sort.kind === 'panel' ? active.sort.view : '');
		context('resourceScheme', active?.unsaved ? 'untitled' : 'file');
		context('resourceExtname', /\.\w+$/.exec(active?.place?.path ?? '')?.[0]);
		if (this.restoring) return;
		const kept = { paths: this.tabs.flatMap((tab) => tab.place?.path ?? []), active: active?.place?.path };
		void opened.store.put('values', [[OPEN_TABS, kept]]);
	}

	/** The files that were open at the end of the last visit. The one that was in front is opened first, so its page comes first. */
	async restore(kept: unknown): Promise<void> {
		const { paths, active } = (kept ?? {}) as { paths?: unknown; active?: unknown };
		if (!Array.isArray(paths)) return;
		this.restoring = true;
		// A file that is gone since the last visit has no tab any more.
		for (const path of paths) if (typeof path === 'string') await this.open(here(path)).catch(() => undefined);
		const front = this.tabs.find((tab) => tab.place?.path === active);
		if (front) this.show(front);
		this.restoring = false;
		this.givePage(this.active);
		this.send();
	}

	// ---- views

	fill(id: string, made_: (view: View) => void): Disposable {
		this.makers.set(id, made_);
		return disposable(() => this.makers.delete(id));
	}

	/** Who takes the songs that are opened. */
	editWith(editor: (song: Song, tab: PageTab) => void): Disposable {
		this.editor = editor;
		return disposable(() => (this.editor = undefined));
	}

	/** The page shows or hides a view. */
	sight(id: string, visible: boolean): void {
		const known = this.views.get(id);
		if (known) return known.setVisible(visible);
		const make = visible ? this.makers.get(id) : undefined;
		if (!make) return;
		const view = new SideView(id);
		this.views.set(id, view);
		make(view);
	}

	/** A message of the page for one of its parts. */
	receive(id: number, message: unknown): void {
		if (this.songs?.id === id) return this.songs.receive(message);
		const view = [...this.views.values()].find(({ page }) => page.id === id);
		(view?.page ?? this.tabs.find(({ shown }) => shown?.page.id === id)?.shown?.page)?.receive(message);
	}
}

export const window = new Window();
