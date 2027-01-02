// The page on a phone (layout.ts says when): the strip with Play is always in sight, one tap changes between the clips, the timeline,
// the code, the mixer and the Browser, and the rest is one list behind the dots. Upright the bars are above and below
// the song, sideways they are one column at its left (phone.css). Upright the place line is the first of all (placeBar.ts).
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { Host } from './host';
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
export type PhonePart = 'song' | 'devices' | 'mixer' | 'visuals' | 'output' | 'browser' | 'files' | 'waves';
type Item = { label: string; detail?: string; run: () => void; /** It opens a page of its own, and Back from that is this list. */ opens?: boolean };

/** The list of the open files. */
const SONGS = 'Open songs';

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
	/** Plays the code as it is now. */
	evaluate(): void;
	/** The editor over the whole page, without the Push. */
	full(): void;
	/** The Push back beside the code. */
	push(): void;
}

export class Phone {
	private readonly save = el('button', 'phone-button phone-save');
	private readonly evaluate = el('button', 'phone-word phone-eval', 'Eval');
	private readonly targets = new Map<string, HTMLButtonElement>();
	private readonly hint: RotateHint;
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
			// A second tap on the name closes its list.
			const shown = parts.back.over(parts.small ? this.part : 'song').at(-1)?.title === SONGS;
			closePages();
			if (!shown) void this.songs();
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
		this.evaluate.title = 'Play the code as it is now (Ctrl+Enter)';
		this.evaluate.addEventListener('click', () => parts.evaluate());
		const push = el('button', 'phone-word phone-push', 'Push');
		push.title = 'Back to the Push, without playing the code';
		push.addEventListener('click', () => parts.push());
		this.path.append(push, this.evaluate, this.save);
		shell.append(this.path, top, this.viewBar());
		this.shell = shell;
		this.hint = new RotateHint(shell);
		// One part of the devices fits; the strips are narrow, so all of them can show.
		host.on('ready', () => shell.classList.contains('small') && host.run('strdltn.parts.mode', 'mixer', 'all'));
		host.on('tabs', () => this.draw());
		parts.actions.watch(() => this.draw());
		this.draw();
	}

	/** The part that fills the page changed. */
	shown(part: PhonePart): void {
		this.part = part;
		this.shell.dataset.part = part;
		this.draw();
	}

	private viewBar(): HTMLElement {
		const bar = el('nav', 'phone-views');
		bar.setAttribute('aria-label', 'Views');
		// Who goes to another view is not typing any more.
		bar.addEventListener('click', () => this.parts.push());
		const add = (id: 'browser' | 'devices' | 'mixer' | 'waves' | 'full' | SongView, label: string, run: () => void) => {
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
		// In sight beside a Push only (phone.css).
		add('waves', 'Waves', () => this.show('waves'));
		add('full', 'Full', () => this.parts.full());
		return bar;
	}

	/** The view the page starts with. A song that is still to come shows in it. */
	openIn(view: SongView | PhonePart): void {
		if (view === 'code' || view === 'session' || view === 'arrangement') {
			this.wanted = view;
			this.draw();
		} else this.parts.show(view);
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
		if (!song) return this.newTrack(view);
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

	/** Draws the place line again when something it says has changed. */
	drawPlace(): void {
		const { small, actions, host } = this.parts;
		const view = `strdltn.${this.part}`;
		// On a large page the parts are in the head of the view: the line is about the song there.
		const parts = small ? { label: actions.shownIn(view), choose: () => host.run(`${view}.parts`) } : undefined;
		this.placeBar.draw({ small, part: this.part, view: this.mode, parts });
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
		this.evaluate.hidden = lit !== 'code';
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
		return this.pick(SONGS, [
			...tabs.all.map((tab) => ({
				label: `$(${tab.id === tabs.activeTab?.id ? 'check' : tab.kind === 'song' ? 'song' : 'text'}) ${tab.title}`,
				detail: [tab.id === tabs.activeTab?.id ? 'shown now' : '', tab.unsaved ? 'not saved' : (tab.path?.split('/').slice(0, -1).join('/') ?? '')].filter(Boolean).join(', '),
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
	private newTrack(view: SongView = 'session'): void {
		this.show('song');
		this.wanted = view;
		this.parts.host.run('strdltn.newTrack', { rename: false });
	}

	private more(): Promise<void> {
		const { tabs, host, actions, status, entries, palette } = this.parts;
		const front = tabs.activeTab;
		// The views have the bar, Save has a button, the parts are in the place line, and Settings are among the page's entries.
		const view = this.part === 'devices' || this.part === 'mixer' || this.part === 'visuals' ? `strdltn.${this.part}` : undefined;
		const own = this.part === 'song' || view ? actions.title(view).filter(({ command }) => !/^strdltn\.(view\.(session|arrangement|code)|saveSong|openSettings|\w+\.(dock|float|parts)$)/.test(command)) : [];
		return this.pick('More', [
			{ label: '$(song) Open songs...', run: () => void this.songs(), opens: true },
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
