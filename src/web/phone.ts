// The page on a phone (layout.ts says when): the strip with Play is always in sight, one tap changes between the clips, the timeline,
// the code, the mixer and the Browser, and the rest is one list behind the dots. Upright the bars are above and below
// the song, sideways they are one column at its left (phone.css). Upright the place line is the first of all (placeBar.ts).
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { Host } from './host';
import { type PartChoice, PARTS_MODES, type PartsView } from '../shared/partChoice';
import { closePages } from './dialog';
import { iconHtml } from './icons';
import { NEON_ICONS } from './neonIcons';
import { PlaceBar } from './placeBar';
import type { Prompts } from './prompts';
import { RotateHint } from './rotateHint';
import type { StatusBar } from './statusBar';
import type { Tabs } from './tabs';
import type { Back } from './back';
import { type Place, ViewHistory } from './viewHistory';

export type SongView = 'session' | 'arrangement' | 'code';
/** What fills the page: the song, or one other thing over it. */
export type PhonePart = 'song' | 'devices' | 'mixer' | 'visuals' | 'output' | 'browser' | 'files';
type Item = { label: string; detail?: string; run: () => void; /** It opens a page of its own, and Back from that is this list. */ opens?: boolean };

const SONG_VIEWS: [SongView, string][] = [
	['session', 'Clips'],
	['arrangement', 'Arrange'],
	['code', 'Code'],
];

export interface PhoneParts {
	host: Host;
	actions: Actions;
	tabs: Tabs;
	status: StatusBar;
	prompts: Prompts;
	/** One part fills the page; on a large one the song is the place. */
	readonly small: boolean;
	/** Fills the page with a part. */
	show(part: PhonePart): void;
	/** The entries of the page's own: Share, Manual, Settings... */
	entries: Item[];
	palette(): void;
	back: Back;
}

export class Phone {
	private readonly save = el('button', 'phone-button phone-save');
	private readonly targets = new Map<string, HTMLButtonElement>();
	private readonly hint: RotateHint;
	/** Over the Devices and the Faders: which parts they show. There is no cursor in sight to choose one. */
	private readonly choice = el('div', 'phone-parts');
	private readonly shell: HTMLElement;
	private part: PhonePart = 'song';
	private readonly views: ViewHistory;
	/** Where the user is. The page puts it where it belongs (main.ts). */
	readonly placeBar: PlaceBar;
	/** The first line upright: where the user is, and Save. */
	readonly path = el('header', 'phone-path');
	/** A view asked for while another kind of file was in front: it shows once the song is. */
	private wanted: SongView | undefined;

	constructor(
		private readonly parts: PhoneParts,
		shell: HTMLElement,
	) {
		const { host } = parts;
		this.placeBar = new PlaceBar(parts.back, parts.tabs, () => {
			closePages();
			void this.songs();
		});
		parts.back.watch(() => this.drawPlace());
		this.views = new ViewHistory(parts.back, () => this.place, (place) => this.goTo(place));
		const top = el('header', 'phone-top');
		const more = el('button', 'phone-button phone-more');
		more.innerHTML = iconHtml('more');
		more.title = 'More';
		more.addEventListener('click', () => void this.more());
		this.save.innerHTML = iconHtml('save');
		this.save.title = 'Save the song in your files';
		this.save.addEventListener('click', () => host.run('strdltn.saveSong'));
		// The strip of the song comes first in it (main.ts).
		top.append(more);
		this.path.append(this.save);
		shell.append(this.path, top, this.choice, this.viewBar());
		this.shell = shell;
		this.hint = new RotateHint(shell);
		// One part of the devices fits; the strips are narrow, so all of them can show.
		host.on('ready', () => shell.classList.contains('small') && host.run('strdltn.parts.mode', 'mixer', 'all'));
		host.on('tabs', () => {
			this.draw();
			void this.drawChoice();
		});
		parts.actions.watch(() => this.draw());
		this.draw();
	}

	/** The part that fills the page changed. */
	shown(part: PhonePart): void {
		this.part = part;
		this.shell.dataset.part = part;
		this.draw();
		void this.drawChoice();
	}

	private viewBar(): HTMLElement {
		const bar = el('nav', 'phone-views');
		bar.setAttribute('aria-label', 'Views');
		const add = (id: 'browser' | 'devices' | 'mixer' | SongView, label: string, run: () => void) => {
			const button = bar.appendChild(el('button', 'phone-view neon-key'));
			button.innerHTML = NEON_ICONS[id];
			button.append(el('span', 'label', label));
			button.dataset.view = id;
			button.addEventListener('click', run);
			this.targets.set(id, button);
		};
		add('browser', 'Browser', () => this.show('browser'));
		for (const [view, label] of SONG_VIEWS) add(view, label, () => this.songView(view));
		add('devices', 'Devices', () => this.show('devices'));
		add('mixer', 'Faders', () => this.show('mixer'));
		return bar;
	}

	/** Another part: a list or a question that is open has no place there. */
	private show(part: PhonePart): void {
		closePages();
		this.parts.show(part);
	}

	/** A view of the song. The one that is in sight already comes back from what is open over it. */
	private songView(view: SongView): void {
		const { host, tabs, back } = this.parts;
		const here = this.part === 'song' && view === this.mode;
		this.show('song');
		if (here) return back.over('song').reverse().forEach((layer) => layer.close());
		if (tabs.activeTab?.kind === 'song') return host.run(`strdltn.view.${view}`);
		const song = tabs.lastSong;
		if (!song) return host.run('strdltn.openDemo', true);
		this.wanted = view;
		host.post({ type: 'tab', tab: song.id, action: 'show' });
	}

	/** The view of the song in front, or undefined when the file in front is not a song. */
	private get mode(): SongView | undefined {
		if (this.parts.tabs.activeTab?.kind !== 'song') return undefined;
		const mode = this.parts.actions.value('strdltn.viewMode');
		return mode === 'session' || mode === 'arrangement' ? mode : mode ? 'code' : undefined;
	}

	/** What fills the page, for Back. Unknown while the song in front has not said how it shows. */
	private get place(): Place | undefined {
		const { mode } = this;
		const part = this.parts.small ? this.part : 'song';
		if (part !== 'song') return { part };
		const { activeTab } = this.parts.tabs;
		return activeTab?.kind === 'song' && !mode ? undefined : { part, tab: activeTab?.id, view: mode };
	}

	private goTo({ part, tab, view }: Place): boolean {
		const { tabs, host, show } = this.parts;
		if (part === 'song' && tab !== undefined && !tabs.all.some(({ id }) => id === tab)) return false;
		show(part);
		if (part !== 'song' || tab === undefined) return true;
		if (tab !== tabs.activeTab?.id) {
			this.wanted = view;
			host.post({ type: 'tab', tab, action: 'show' });
		} else if (view && view !== this.mode) host.run(`strdltn.view.${view}`);
		return true;
	}

	private async drawChoice(): Promise<void> {
		const { host } = this.parts;
		const view = this.part;
		if (view !== 'devices' && view !== 'mixer') return;
		const { mode, parts } = (await host.ask('strdltn.parts.list', view)) as PartChoice;
		if (view !== this.part) return;
		const names = mode === 'chosen' ? parts.map((part, chain) => this.partButton(view, part, chain)) : [];
		this.choice.replaceChildren(this.modeList(view, mode), ...names);
		this.choice.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
	}

	private modeList(view: PartsView, mode: PartChoice['mode']): HTMLSelectElement {
		const list = el('select', 'phone-mode');
		list.setAttribute('aria-label', 'Parts to show');
		list.append(...PARTS_MODES.map((one) => new Option(one.label, one.mode, false, one.mode === mode)));
		list.addEventListener('change', () => {
			this.parts.host.run('strdltn.parts.mode', view, list.value);
			void this.drawChoice();
		});
		return list;
	}

	private partButton(view: PartsView, { name, color, shown }: PartChoice['parts'][number], chain: number): HTMLElement {
		const button = el('button', `phone-part${shown ? ' active' : ''}`, name);
		if (color) button.style.setProperty('--track-color', color);
		button.addEventListener('click', () => {
			this.parts.host.run('strdltn.parts.choose', view, chain);
			void this.drawChoice();
		});
		return button;
	}

	private drawPlace(): void {
		this.placeBar.draw({ small: this.parts.small, part: this.part, view: this.mode });
	}

	private draw(): void {
		const { tabs, host } = this.parts;
		this.drawPlace();
		this.save.hidden = !tabs.activeTab?.unsaved;
		this.views.changed();
		const { mode } = this;
		if (mode && this.wanted) {
			host.run(`strdltn.view.${this.wanted}`);
			this.wanted = undefined;
		}
		const lit = this.part === 'song' ? mode : this.part;
		for (const [id, button] of this.targets) {
			button.classList.toggle('active', id === lit);
			button.setAttribute('aria-pressed', String(id === lit));
		}
		if (lit === 'arrangement' || lit === 'session') this.hint.offer();
		else this.hint.close();
	}

	// ---- the two lists

	private async pick(title: string, items: Item[]): Promise<void> {
		const rows = items.map(({ label, detail }) => ({ label, ...(detail ? { description: detail } : {}) }));
		const at = await this.parts.prompts.pick(rows, title, '', (row) => {
			const item = items[row];
			if (item?.opens) item.run();
			return !!item?.opens;
		});
		if (at !== undefined) items[at]!.run();
	}

	private songs(): Promise<void> {
		const { tabs, host } = this.parts;
		return this.pick('Open files', [
			...tabs.all.map((tab) => ({
				label: tab.title,
				...(tab.id === tabs.activeTab?.id ? { detail: 'in front' } : tab.unsaved ? { detail: 'not saved' } : {}),
				run: () => {
					this.show('song');
					host.post({ type: 'tab', tab: tab.id, action: 'show' });
				},
			})),
			{ label: '$(add) New track', run: () => this.newTrack() },
			{ label: '$(files) All files...', run: () => this.show('files') },
		]);
	}

	/** It opens on its clips, with no name asked for. */
	private newTrack(): void {
		this.show('song');
		this.wanted = 'session';
		this.parts.host.run('strdltn.newTrack', { rename: false });
	}

	private more(): Promise<void> {
		const { tabs, host, actions, status, entries, palette } = this.parts;
		const front = tabs.activeTab;
		// The views have the bar, Save has a button, and Settings are among the page's entries.
		const view = this.part === 'devices' || this.part === 'mixer' || this.part === 'visuals' ? `strdltn.${this.part}` : undefined;
		const own = this.part === 'song' || view ? actions.title(view).filter(({ command }) => !/^strdltn\.(view\.(session|arrangement|code)|saveSong|openSettings|\w+\.(dock|float)$)/.test(command)) : [];
		return this.pick('More', [
			{ label: '$(song) Open files...', run: () => void this.songs(), opens: true },
			{ label: '$(files) All files...', run: () => this.show('files') },
			...own.map(({ command, title, icon }) => ({ label: `${icon?.startsWith('$(') ? `${icon} ` : ''}${title.replace(/^strdltn: /, '')}`, run: () => host.run(command) })),
			...(front ? [{ label: `$(close) Close ${front.title}`, run: () => host.post({ type: 'tab', tab: front.id, action: 'close' }) }] : []),
			...status.signs.map(({ text, run }) => ({ label: text, run })),
			{ label: '$(eye) Visuals', run: () => this.show('visuals') },
			{ label: '$(text) Output', run: () => this.show('output') },
			...entries,
			{ label: '$(search) All commands...', run: palette },
		]);
	}
}
