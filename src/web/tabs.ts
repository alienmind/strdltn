// The open files: their tabs, the path and the buttons of the one in front, and its page below. A song's page is one for
// all songs, so it stays where it is while the tabs of songs change.
import type { TabInfo, ToShell } from '../host/web/protocol';
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { Host } from './host';
import { iconHtml } from './icons';
import { fileIcon } from './fileKinds';
import { redraw } from './redraw';
import { showFile } from './viewer';
import type { Views } from './views';

type Mount = Extract<ToShell, { type: 'mount' }>;

export class Tabs {
	/** The open files, without the view that has a place of its own. */
	private tabs: TabInfo[] = [];
	private every: TabInfo[] = [];
	private away: HTMLElement | undefined;
	private active: number | undefined;
	/** The files that are only shown, by tab. */
	private readonly files = new Map<number, HTMLElement>();
	private song: number | undefined;
	/** The song that was in front last. */
	private last: number | undefined;
	private readonly list = el('div', 'tab-list');
	private readonly buttons = el('div', 'actions');
	/** Buttons of the page beside those of the open tab. */
	readonly tools = el('div', 'actions');
	/** Where the user is: the page fills it (placeBar.ts). */
	readonly path = el('div', 'crumbs');
	private readonly pages = el('div', 'pages');
	private readonly empty = el('div', 'nothing-open');

	constructor(
		private readonly host: Host,
		private readonly views: Views,
		private readonly actions: Actions,
		into: HTMLElement,
	) {
		const strip = el('div', 'tabs');
		strip.append(this.list, this.buttons, this.tools);
		this.empty.append(el('p', undefined, 'No file is open.'), this.opener('New track', () => host.run('strdltn.newTrack', { rename: false })), this.opener('Open the demo song', () => host.run('strdltn.openDemo')), this.opener('Open an example...', () => host.run('strdltn.openExample')), this.opener('Open the manual', () => host.post({ type: 'file', request: { action: 'open', path: 'help/USERMANUAL.md' } })));
		this.pages.append(this.empty);
		into.append(strip, this.path, this.pages);
		host.on('tabs', ({ tabs, active }) => this.show(tabs, active));
		host.on('shown', ({ tab, content }) => {
			const page = el('div', 'file-page');
			showFile(page, this.tabs.find((one) => one.id === tab)?.path ?? '', content, host);
			this.files.set(tab, page);
			this.pages.append(page);
			this.front();
		});
		actions.watch(() => actions.fill(this.buttons));
	}

	get activeTab(): TabInfo | undefined {
		return this.tabs.find((tab) => tab.id === this.active);
	}

	get all(): readonly TabInfo[] {
		return this.tabs;
	}

	/** The song in front, or the one that was before another kind of file came. */
	get lastSong(): TabInfo | undefined {
		const songs = this.tabs.filter((tab) => tab.kind === 'song');
		return songs.find((tab) => tab.id === this.last) ?? songs[0];
	}

	place({ webview, place }: Mount, root: HTMLElement): void {
		if (place === 'song') this.song = webview;
		this.pages.append(root);
		this.front();
	}

	/** A message of the page for the song's view. */
	tellSong(message: unknown): void {
		this.views.tell(this.song, message);
	}

	get songRoot(): HTMLElement | undefined {
		return this.views.rootOf(this.song);
	}

	/** The last song comes to the front. */
	showSong(): void {
		const song = this.lastSong;
		if (song && song.id !== this.active) this.host.post({ type: 'tab', tab: song.id, action: 'show' });
	}

	/** Closes the tab of a view of the extension. */
	closeView(root: HTMLElement | undefined): void {
		const tab = root && this.every.find(({ webview }) => this.views.rootOf(webview) === root);
		if (tab) this.host.post({ type: 'tab', tab: tab.id, action: 'close' });
	}

	/** A view of the extension that the page shows beside the tabs: it is none of them, and a song stays in front. */
	putAway(root: HTMLElement): void {
		this.away = root;
		this.show(this.every, this.active);
	}

	focus(): void {
		this.views.focus(this.activeRoot());
	}

	private opener(name: string, run: () => void): HTMLElement {
		const button = el('button', 'plain', name);
		button.addEventListener('click', run);
		return button;
	}

	private show(tabs: TabInfo[], active: number | undefined): void {
		const before = this.active;
		const away = this.away && tabs.find(({ webview }) => this.views.rootOf(webview) === this.away);
		this.every = tabs;
		this.tabs = tabs.filter((tab) => tab !== away);
		this.active = active;
		if (away && active === away.id) this.showSong();
		if (this.activeTab?.kind === 'song') this.last = active;
		for (const [id, page] of this.files) {
			if (tabs.some((tab) => tab.id === id)) continue;
			page.remove();
			this.files.delete(id);
		}
		redraw(this.list, tabs.map((tab) => this.tab(tab)));
		this.list.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		this.actions.fill(this.buttons);
		this.front();
		document.title = `${this.activeTab?.title ? `${this.activeTab.title} - ` : ''}[str]dltn Live[code]`;
		if (before !== active) this.focus();
	}

	private tab(tab: TabInfo): HTMLElement {
		const node = el('div', `tab${tab.id === this.active ? ' active' : ''}`);
		node.dataset.tab = String(tab.id);
		const act = (action: 'show' | 'close') => this.host.post({ type: 'tab', tab: tab.id, action });
		const name = el('button', 'tab-name');
		name.innerHTML = tab.path || tab.unsaved ? fileIcon(tab.path ?? 'a.strudel') : iconHtml('gallery');
		name.append(el('span', undefined, tab.title));
		name.title = tab.unsaved ? `${tab.title}: not in your files yet, Ctrl+S saves it` : (tab.path ?? tab.title);
		node.classList.toggle('unsaved', !!tab.unsaved);
		name.addEventListener('click', () => act('show'));
		const close = el('button', 'tab-close');
		close.innerHTML = iconHtml('close');
		close.title = 'Close';
		close.addEventListener('click', () => act('close'));
		node.append(name, close);
		node.addEventListener('auxclick', (event) => event.button === 1 && act('close'));
		return node;
	}

	private activeRoot(): HTMLElement | undefined {
		const tab = this.activeTab;
		if (!tab) return undefined;
		return tab.kind === 'song' ? this.songRoot : tab.kind === 'file' ? this.files.get(tab.id) : this.views.rootOf(tab.webview);
	}

	private front(): void {
		const root = this.activeRoot();
		this.empty.hidden = !!this.activeTab;
		for (const page of this.pages.children) {
			if (page === this.empty) continue;
			if (page.classList.contains('view')) this.views.setShown(page as HTMLElement, page === root);
			else (page as HTMLElement).hidden = page !== root;
		}
	}
}
