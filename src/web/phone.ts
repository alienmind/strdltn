// The page on a phone (layout.ts says when): Play is always in sight, one tap changes between the clips, the timeline,
// the code, the mixer and the Browser, and the rest is one list behind the dots. Upright the bars are above and below
// the song, sideways they are one column at its left (phone.css).
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { Host } from './host';
import { type PartChoice, PARTS_MODES, type PartsView } from '../shared/partChoice';
import { iconHtml } from './icons';
import type { Prompts } from './prompts';
import { RotateHint } from './rotateHint';
import type { StatusBar } from './statusBar';
import type { Tabs } from './tabs';

type SongView = 'session' | 'arrangement' | 'code';
/** What fills the page: the song, or one other thing over it. */
export type PhonePart = 'song' | 'devices' | 'mixer' | 'visuals' | 'output' | 'browser' | 'files';
type Item = { label: string; detail?: string; run: () => void };

const SONG_VIEWS: [SongView, string, string][] = [
	['session', 'Clips', 'media/modes/session-dark.svg'],
	['arrangement', 'Arrange', 'media/modes/arrangement-dark.svg'],
	['code', 'Code', 'media/modes/strudel-dark.svg'],
];

export interface PhoneParts {
	host: Host;
	actions: Actions;
	tabs: Tabs;
	status: StatusBar;
	prompts: Prompts;
	/** Fills the page with a part. */
	show(part: PhonePart): void;
	/** The entries of the page's own: Share, Manual, Settings... */
	entries: Item[];
	palette(): void;
}

export class Phone {
	private readonly name = el('button', 'phone-name');
	private readonly save = el('button', 'phone-button phone-save');
	private readonly play = el('button', 'phone-button phone-play');
	private readonly targets = new Map<string, HTMLButtonElement>();
	private readonly hint: RotateHint;
	/** Over the Devices and the Faders: which parts they show. There is no cursor in sight to choose one. */
	private readonly choice = el('div', 'phone-parts');
	private readonly shell: HTMLElement;
	private part: PhonePart = 'song';
	/** A view asked for while another kind of file was in front: it shows once the song is. */
	private wanted: SongView | undefined;

	constructor(
		private readonly parts: PhoneParts,
		shell: HTMLElement,
	) {
		const { host } = parts;
		const top = el('header', 'phone-top');
		const more = el('button', 'phone-button phone-more');
		more.innerHTML = iconHtml('more');
		more.title = 'More';
		more.addEventListener('click', () => void this.more());
		this.name.title = 'The open files';
		this.name.addEventListener('click', () => void this.songs());
		this.save.innerHTML = iconHtml('save');
		this.save.title = 'Save the song in your files';
		this.save.addEventListener('click', () => host.run('strdltn.saveSong'));
		this.play.addEventListener('click', () => host.run('strdltn.togglePlay'));
		top.append(this.name, this.save, more, this.play);
		shell.append(top, this.choice, this.views());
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

	private views(): HTMLElement {
		const bar = el('nav', 'phone-views');
		bar.setAttribute('aria-label', 'Views');
		const add = (id: string, label: string, icon: string, run: () => void) => {
			const button = bar.appendChild(el('button', 'phone-view'));
			button.innerHTML = iconHtml(icon);
			button.append(el('span', undefined, label));
			button.dataset.view = id;
			button.addEventListener('click', run);
			this.targets.set(id, button);
		};
		for (const [view, label, icon] of SONG_VIEWS) add(view, label, icon, () => this.songView(view));
		add('devices', 'Devices', 'knobs', () => this.parts.show('devices'));
		add('mixer', 'Faders', 'faders', () => this.parts.show('mixer'));
		add('browser', 'Browser', 'media/strdltn.svg', () => this.parts.show('browser'));
		return bar;
	}

	private songView(view: SongView): void {
		const { host, tabs } = this.parts;
		this.parts.show('song');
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

	private draw(): void {
		const { actions, tabs, host } = this.parts;
		const playing = actions.value('strdltn.playing') === true;
		this.play.innerHTML = iconHtml(playing ? 'debug-stop' : 'play');
		this.play.title = playing ? 'Stop' : 'Play';
		this.play.setAttribute('aria-label', this.play.title);
		this.play.classList.toggle('on', playing);
		this.name.textContent = tabs.activeTab?.title ?? 'No file';
		this.save.hidden = !tabs.activeTab?.unsaved;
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
		const at = await this.parts.prompts.pick(rows, title, '');
		if (at !== undefined) items[at]!.run();
	}

	private songs(): Promise<void> {
		const { tabs, host } = this.parts;
		return this.pick('Open files', [
			...tabs.all.map((tab) => ({
				label: tab.title,
				...(tab.id === tabs.activeTab?.id ? { detail: 'in front' } : tab.unsaved ? { detail: 'not saved' } : {}),
				run: () => {
					this.parts.show('song');
					host.post({ type: 'tab', tab: tab.id, action: 'show' });
				},
			})),
			{ label: '$(files) All files...', run: () => this.parts.show('files') },
		]);
	}

	private more(): Promise<void> {
		const { tabs, host, actions, status, entries, palette } = this.parts;
		const front = tabs.activeTab;
		// The views have the bar, Save has a button, and Settings are among the page's entries.
		const view = this.part === 'devices' || this.part === 'mixer' || this.part === 'visuals' ? `strdltn.${this.part}` : undefined;
		const own = this.part === 'song' || view ? actions.title(view).filter(({ command }) => !/^strdltn\.(view\.(session|arrangement|code)|saveSong|openSettings|\w+\.(dock|float)$)/.test(command)) : [];
		return this.pick('More', [
			{ label: '$(song) Open files...', run: () => void this.songs() },
			{ label: '$(files) All files...', run: () => this.parts.show('files') },
			...own.map(({ command, title, icon }) => ({ label: `${icon?.startsWith('$(') ? `${icon} ` : ''}${title.replace(/^strdltn: /, '')}`, run: () => host.run(command) })),
			...(front ? [{ label: `$(close) Close ${front.title}`, run: () => host.post({ type: 'tab', tab: front.id, action: 'close' }) }] : []),
			...status.signs.map(({ text, run }) => ({ label: text, run })),
			{ label: '$(eye) Visuals', run: () => this.parts.show('visuals') },
			{ label: '$(text) Output', run: () => this.parts.show('output') },
			...entries,
			{ label: '$(search) All commands...', run: palette },
		]);
	}
}
