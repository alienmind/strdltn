// The window of the web editor: its tabs, the views at the side and below, and which of them can be seen. The page draws
// them; what is open and in front is decided here.
import { Disposable, EventEmitter, type Range } from './basics';
import { runCommand } from './commands';
import { documents, type TextDocument } from './documents';
import { files, ROOT } from './files';
import type { TabInfo } from './protocol';
import { post } from './shell';
import { opened } from './store';
import { Uri } from './uri';
import { SongPage, SongWebview, Webview } from './webviews';

export class TabInputText {
	constructor(readonly uri: Uri) {}
}
export class TabInputCustom {
	constructor(
		readonly uri: Uri,
		readonly viewType: string,
	) {}
}
export class TabInputWebview {
	constructor(readonly viewType: string) {}
}

const SONG = 'strdltn.editor';
const OPEN_TABS = 'tabs';

interface CustomEditorProvider {
	resolveCustomTextEditor(document: TextDocument, panel: WebviewPanel, token: unknown): unknown;
}
interface ViewProvider {
	resolveWebviewView(view: WebviewView, context: unknown, token: unknown): unknown;
}

let made = 0;

export class Tab {
	readonly id = ++made;
	readonly isDirty = false;
	readonly isPinned = false;
	readonly isPreview = false;
	panel?: WebviewPanel;

	constructor(
		private readonly owner: Window,
		readonly input: TabInputText | TabInputCustom | TabInputWebview,
		public label: string,
	) {}

	get isActive(): boolean {
		return this.owner.active === this;
	}

	get uri(): Uri | undefined {
		return 'uri' in this.input ? this.input.uri : undefined;
	}

	info(): TabInfo {
		const kind = this.input instanceof TabInputCustom ? 'song' : this.input instanceof TabInputText ? 'file' : 'panel';
		const { uri, panel } = this;
		return { id: this.id, title: this.label, kind, ...(uri ? { path: uri.path.slice(ROOT.length + 1) } : {}), ...('viewType' in this.input ? { viewType: this.input.viewType } : {}), ...(panel ? { webview: panel.webview.id } : {}) };
	}
}

/** An editor tab with a page of the extension: a song, the gallery, the Welcome Screen. */
export class WebviewPanel {
	iconPath: unknown;
	readonly viewColumn = 1;
	private closed = false;
	readonly viewState = new EventEmitter<{ webviewPanel: WebviewPanel }>();
	private readonly gone = new EventEmitter<void>();
	readonly onDidChangeViewState = this.viewState.event;
	readonly onDidDispose = this.gone.event;

	constructor(
		private readonly owner: Window,
		readonly tab: Tab,
		readonly webview: Webview,
		readonly viewType: string,
	) {}

	get title(): string {
		return this.tab.label;
	}
	set title(title: string) {
		this.tab.label = title;
		this.owner.send();
	}
	get active(): boolean {
		return this.tab.isActive;
	}
	get visible(): boolean {
		return this.tab.isActive;
	}
	reveal(_column?: number, _preserveFocus?: boolean): void {
		if (!this.closed) this.owner.show(this.tab);
	}
	dispose(): void {
		if (this.closed) return;
		this.closed = true;
		this.owner.remove(this.tab);
		this.gone.fire();
		this.webview.dispose();
	}
}

/** A view at the side or below. It is made when it is first seen, and then stays. */
export class WebviewView {
	title: string | undefined;
	description: string | undefined;
	visible = true;
	private readonly sight = new EventEmitter<void>();
	private readonly gone = new EventEmitter<void>();
	readonly onDidChangeVisibility = this.sight.event;
	readonly onDidDispose = this.gone.event;
	readonly webview: Webview;

	constructor(readonly viewType: string) {
		this.webview = new Webview('view', viewType);
	}

	show(preserveFocus = false): void {
		post({ type: 'reveal', view: this.viewType, focus: !preserveFocus });
	}

	setVisible(visible: boolean): void {
		if (this.visible === visible) return;
		this.visible = visible;
		this.sight.fire();
	}
}

export class Window {
	readonly tabs: Tab[] = [];
	active: Tab | undefined;
	private readonly tabsChanged = new EventEmitter<{ opened: Tab[]; closed: Tab[]; changed: Tab[] }>();
	private readonly groupsChanged = new EventEmitter<{ opened: unknown[]; closed: unknown[]; changed: unknown[] }>();
	private readonly providers = new Map<string, ViewProvider>();
	private readonly views = new Map<string, WebviewView>();
	private readonly editors = new Map<string, CustomEditorProvider>();
	private songs: SongPage | undefined;
	private restoring = false;

	constructor() {
		documents.renamed.event(({ from, to }) => void this.renamed(from.path, to.path));
	}

	// ---- tabs

	readonly tabGroups = ((window: Window) => {
		const group = {
			isActive: true,
			viewColumn: 1,
			get tabs() {
				return window.tabs;
			},
			get activeTab() {
				return window.active;
			},
		};
		return {
			all: [group],
			activeTabGroup: group,
			onDidChangeTabs: this.tabsChanged.event,
			onDidChangeTabGroups: this.groupsChanged.event,
			close: async (which: Tab | readonly Tab[]) => {
				for (const tab of Array.isArray(which) ? [...which] : [which as Tab]) window.close(tab);
				return true;
			},
		};
	})(this);

	/** Opens a file: a song in the Strudel editor, anything else to look at. */
	async open(uri: Uri): Promise<TextDocument | undefined> {
		const known = this.tabs.find((tab) => tab.uri?.path === uri.path);
		if (known) {
			this.show(known);
			return documents.all.get(uri.path);
		}
		return uri.path.endsWith('.strudel') ? this.openSong(uri) : this.openFile(uri);
	}

	private async openSong(uri: Uri): Promise<TextDocument> {
		const document = await documents.open(uri);
		// Asked for twice while it was read: one tab.
		const known = this.tabs.find((tab) => tab.uri?.path === uri.path);
		if (known) {
			this.show(known);
			return document;
		}
		this.songs ??= new SongPage();
		const tab = new Tab(this, new TabInputCustom(uri, SONG), nameOf(uri));
		const panel = new WebviewPanel(this, tab, new SongWebview(this.songs, () => this.show(tab)), SONG);
		this.add(tab, panel);
		await this.editors.get(SONG)?.resolveCustomTextEditor(document, panel, undefined);
		if (this.active === tab && !this.restoring) this.songs.give(panel.webview as SongWebview);
		this.changed([], [], [tab]);
		return document;
	}

	private async openFile(uri: Uri): Promise<undefined> {
		const isText = /\.(md|json|txt|code-profile|code-workspace|gitignore|gitattributes|sh|js|ts|csv|log)$/i.test(uri.path) || !/\.\w+$/.test(uri.path);
		const content = isText ? { text: new TextDecoder().decode(await files.readFile(uri)) } : { url: files.webUri(uri).toString() };
		const tab = new Tab(this, new TabInputText(uri), nameOf(uri));
		this.add(tab);
		post({ type: 'shown', tab: tab.id, content });
	}

	createPanel(viewType: string, title: string): WebviewPanel {
		const tab = new Tab(this, new TabInputWebview(viewType), title);
		const panel = new WebviewPanel(this, tab, new Webview('panel', viewType), viewType);
		this.add(tab, panel);
		return panel;
	}

	private add(tab: Tab, panel?: WebviewPanel): void {
		if (panel) tab.panel = panel;
		this.tabs.splice(this.active ? this.tabs.indexOf(this.active) + 1 : this.tabs.length, 0, tab);
		const before = this.active;
		this.active = tab;
		before?.panel?.viewState.fire({ webviewPanel: before.panel });
		this.changed([tab], [], before ? [before] : []);
	}

	show(tab: Tab): void {
		if (this.active === tab || !this.tabs.includes(tab)) return;
		const before = this.active;
		this.active = tab;
		if (!this.restoring && tab.panel?.webview instanceof SongWebview) this.songs?.give(tab.panel.webview);
		for (const one of [before, tab]) if (one?.panel) one.panel.viewState.fire({ webviewPanel: one.panel });
		this.changed([], [], [tab, ...(before ? [before] : [])]);
	}

	close(tab: Tab): void {
		if (tab.panel) tab.panel.dispose();
		else this.remove(tab);
	}

	remove(tab: Tab): void {
		const at = this.tabs.indexOf(tab);
		if (at < 0) return;
		this.tabs.splice(at, 1);
		const next = this.tabs[at] ?? this.tabs[at - 1];
		if (this.active === tab) {
			this.active = undefined;
			if (next) this.show(next);
		}
		this.changed([], [tab], []);
		const document = tab.uri && documents.all.get(tab.uri.path);
		// After the panel's own end, which still reads the document.
		if (document) queueMicrotask(() => documents.close(document));
	}

	private async renamed(from: string, to: string): Promise<void> {
		const moved = (path: string) => (path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : undefined);
		const front = this.active;
		for (const tab of [...this.tabs]) {
			const path = tab.uri && moved(tab.uri.path);
			if (!path) continue;
			this.close(tab);
			await this.open(Uri.file(path));
		}
		for (const document of [...documents.all.values()]) if (moved(document.uri.path)) documents.close(document);
		if (front && this.tabs.includes(front)) this.show(front);
	}

	private changed(opened: Tab[], closed: Tab[], changed: Tab[]): void {
		this.send();
		this.tabsChanged.fire({ opened, closed, changed });
		this.groupsChanged.fire({ opened: [], closed: [], changed: this.tabGroups.all });
	}

	send(): void {
		post({ type: 'tabs', tabs: this.tabs.map((tab) => tab.info()), ...(this.active ? { active: this.active.id } : {}) });
		const input = this.active?.input;
		runCommand('setContext', 'activeCustomEditorId', input instanceof TabInputCustom ? input.viewType : '');
		runCommand('setContext', 'activeWebviewPanelId', input instanceof TabInputWebview ? input.viewType : '');
		runCommand('setContext', 'resourceExtname', /\.\w+$/.exec(this.active?.uri?.path ?? '')?.[0] ?? '');
		if (this.restoring) return;
		const kept = { paths: this.tabs.flatMap((tab) => tab.uri?.path ?? []), active: this.active?.uri?.path };
		void opened.store.put('values', [[OPEN_TABS, kept]]);
	}

	/** The files that were open at the end of the last visit. The one that was in front is opened first, so its page comes first. */
	async restore(kept: unknown): Promise<void> {
		const { paths, active } = (kept ?? {}) as { paths?: unknown; active?: unknown };
		if (!Array.isArray(paths)) return;
		this.restoring = true;
		for (const path of paths) if (typeof path === 'string') await this.open(Uri.file(path)).catch(() => undefined);
		const front = this.tabs.find((tab) => tab.uri?.path === active);
		if (front) this.show(front);
		this.restoring = false;
		if (this.active?.panel?.webview instanceof SongWebview) this.songs?.give(this.active.panel.webview);
		this.send();
	}

	// ---- views

	registerView(id: string, provider: ViewProvider): Disposable {
		this.providers.set(id, provider);
		return new Disposable(() => this.providers.delete(id));
	}

	registerEditor(viewType: string, provider: CustomEditorProvider): Disposable {
		this.editors.set(viewType, provider);
		return new Disposable(() => this.editors.delete(viewType));
	}

	/** The page shows or hides a view. */
	sight(id: string, visible: boolean): void {
		const known = this.views.get(id);
		if (known) return known.setVisible(visible);
		const provider = visible ? this.providers.get(id) : undefined;
		if (!provider) return;
		const view = new WebviewView(id);
		this.views.set(id, view);
		void provider.resolveWebviewView(view, {}, undefined);
	}

	/** The webview a message of the page is for. */
	webview(id: number): Webview | undefined {
		return [...this.views.values()].find((view) => view.webview.id === id)?.webview ?? this.tabs.find((tab) => tab.panel?.webview.id === id)?.panel?.webview;
	}

	songMessage(id: number, message: unknown): boolean {
		if (this.songs?.webview !== id) return false;
		this.songs.receive(message);
		return true;
	}

	/** `showTextDocument`: there is no text editor here, so the song opens in the Strudel editor, at the place asked for. */
	async showDocument(what: TextDocument | Uri, options?: { selection?: Range }) {
		const uri = what instanceof Uri ? what : what.uri;
		const document = (await this.open(uri)) ?? (await documents.open(uri));
		const offset = options?.selection && document.offsetAt(options.selection.start);
		if (offset !== undefined) void this.active?.panel?.webview.postMessage({ type: 'select', offset });
		return { document, selection: options?.selection, viewColumn: 1, visibleRanges: [], setDecorations: () => undefined, revealRange: () => undefined, edit: async () => false };
	}
}

const nameOf = (uri: Uri) => uri.path.split('/').pop() ?? uri.path;

export const window = new Window();
export const OPEN_TABS_KEY = OPEN_TABS;
