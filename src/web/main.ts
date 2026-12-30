// The web editor: the Browser, the songs and the panel of the extension in one page, with nothing to install. The
// extension's host code runs in a worker (src/host/web), and the files are in the browser's storage.
import '../shared/tokens.css';
import '../ui/fonts/inter.css';
import './theme.css';
import './page.css';
import './phone.css';
import { el } from '../ui/dom';
import { Actions } from './actions';
import { App } from './app/app';
import { FilesView } from './filesView';
import { Host } from './host';
import { iconHtml } from './icons';
import { undoKey } from './keys';
import { Layout } from './layout';
import { longPressMenus } from './longPress';
import { PageMidi } from './midi';
import { Panel } from './panel';
import { Phone, type PhonePart } from './phone';
import { Prompts } from './prompts';
import { openSettings } from './settingsDialog';
import { openShare } from './shareDialog';
import { StatusBar } from './statusBar';
import { Tabs } from './tabs';
import { Views } from './views';
import { fromAddress, fromLightEditor, sharedSong, taken } from './visit';
import { VisualsPanel } from './visualsPanel';

const BROWSER = 'strdltn.browser';
const part = (name: string) => document.querySelector<HTMLElement>(`.${name}`)!;

class WebEditor {
	private readonly host = new Host((problem) => this.failed(problem));
	private readonly actions = new Actions(this.host);
	private readonly prompts = new Prompts(this.host);
	private readonly status = new StatusBar(this.host, part('status'));
	private readonly app = new App(this.host, this.status, this.prompts, () => this.actions.value('strdltn.playing') === true);
	private readonly views = new Views(this.host, (mounted, root) => this.place(mounted, root), (problem) => void this.prompts.notice(`A view did not load. ${problem}`, 'error'));
	private readonly tabs = new Tabs(this.host, this.views, this.actions, part('songs'));
	private readonly visuals = new VisualsPanel((key, value) => this.host.post({ type: 'setting', key, value }));
	private readonly files = new FilesView(this.host, () => this.layout.showSong());
	private readonly sideTitle = el('span');
	private readonly sideActions = el('div', 'actions');
	private readonly browser = el('div', 'browser-place');
	private readonly rail = new Map<string, HTMLButtonElement>();
	private side: 'browser' | 'files' = 'browser';
	private running = false;
	/** The tab in front. */
	private front: number | undefined;
	private readonly panel = new Panel(this.host, this.views, this.actions, part('panel'), this.visuals.root, (front, shown) => this.visuals.setShown(shown && front === 'strdltn.visuals'));
	private phone: Phone | undefined;
	private readonly layout: Layout = new Layout(part('shell'), part('side-line'), part('panel-line'), () => this.arranged());

	start(): void {
		this.drawRail();
		const head = part('side-head');
		head.append(this.sideTitle, this.sideActions, this.files.buttons);
		part('side-body').append(this.browser, this.files.root);
		this.actions.watch(() => this.actions.fill(this.sideActions, BROWSER));
		this.listen();
		this.midi();
		this.phone = this.drawPhone();
		longPressMenus(part('shell'));
		const { song, problem } = fromAddress();
		const light = fromLightEditor();
		this.host.post({ type: 'start', base: new URL('.', document.baseURI).href, songs: [light, song].filter((one) => one !== undefined), ...(this.layout.small ? { opensIn: 'session' as const } : {}) });
		if (problem) void this.prompts.notice(problem, 'error');
		this.onlyOnce();
	}

	private listen(): void {
		const { host } = this;
		host.on('ready', () => {
			this.running = true;
			taken();
			part('starting').remove();
			// The host registers its views in the same turn, so they are there when this arrives.
			this.arranged();
			void this.app.keepFiles();
		});
		host.on('failed', ({ message }) => this.failed(message));
		host.on('settings', ({ values }) => this.visuals.settings(values));
		host.on('reveal', ({ view, focus }) => this.reveal(view, focus));
		host.on('tabs', ({ active }) => {
			if (active !== this.front) this.layout.showSong();
			this.front = active;
		});
		host.on('openSettings', () => this.settings());
		host.on('external', ({ url }) => /^https?:/.test(url) && this.external(url));
		host.on('clipboard', ({ text }) => void navigator.clipboard.writeText(text).catch(() => this.prompts.notice(`The browser did not let this page copy. The text: ${text}`, 'warning')));
		host.on('download', ({ name, data }) => this.download(name, data));
		// In the capture phase: a key bound in package.json wins over a view, as in VS Code.
		window.addEventListener('keydown', (event) => this.key(event), { capture: true });
		window.addEventListener('hashchange', () => this.address());
		// The last typed letters: the worker writes them before it ends with the page.
		window.addEventListener('pagehide', () => host.post({ type: 'flush' }));
		document.addEventListener('visibilitychange', () => document.hidden && host.post({ type: 'flush' }));
		// A file dropped beside a view would replace the page.
		for (const type of ['dragover', 'drop'] as const) window.addEventListener(type, (event) => !event.defaultPrevented && event.dataTransfer?.types.includes('Files') && event.preventDefault());
	}

	private place(mounted: Parameters<Tabs['place']>[0], root: HTMLElement): void {
		if (mounted.view === BROWSER) this.browser.replaceChildren(root);
		else if (this.panel.has(mounted.view)) this.panel.place(mounted, root);
		else this.tabs.place(mounted, root);
		if (mounted.place === 'song') this.visuals.watch(root);
	}

	// ---- the parts of the page

	private drawRail(): void {
		const rail = part('rail');
		const add = (name: string, icon: string, title: string, run: () => void) => {
			const button = rail.appendChild(el('button', 'rail-button'));
			button.innerHTML = iconHtml(icon);
			button.title = title;
			button.setAttribute('aria-label', title);
			button.addEventListener('click', run);
			this.rail.set(name, button);
		};
		add('browser', 'media/strdltn.svg', 'Browser', () => this.showSide('browser'));
		add('files', 'files', 'Files', () => this.showSide('files'));
		add('panel', 'layout-panel', 'Devices, Faders and Visuals', () => this.layout.showPanel(!this.layout.panelShown));
		rail.append(el('div', 'rail-space'));
		for (const { icon, label, run } of this.services()) add(label, icon, label, run);
	}

	/** What the page does beside its views: at the foot of the rail, and in a phone's list. */
	private services(): { icon: string; label: string; run: () => void }[] {
		// A server that asks for a sign-in says where the way out is.
		const out = document.querySelector<HTMLMetaElement>('meta[name=sign-out]')?.content;
		return [
			{ icon: 'share', label: 'Share the song as a link', run: () => void this.share() },
			{ icon: 'text', label: 'Manual', run: () => this.host.post({ type: 'file', request: { action: 'open', path: 'help/USERMANUAL.md' } }) },
			{ icon: 'gear', label: 'Settings', run: () => this.settings() },
			...(out ? [{ icon: 'sign-out', label: 'Sign out', run: () => location.assign(out) }] : []),
		];
	}

	private drawPhone(): Phone {
		const { host, actions, tabs, status, prompts } = this;
		return new Phone(
			{
				host,
				actions,
				tabs,
				status,
				prompts,
				show: (which) => this.fill(which),
				entries: this.services().map(({ icon, label, run }) => ({ label: `$(${icon}) ${label}`, run })),
				palette: () => void this.palette(),
			},
			part('shell'),
		);
	}

	/** On a phone one part fills the page. */
	private fill(which: PhonePart): void {
		if (which === 'song') return this.layout.showSong();
		if (which === 'browser' || which === 'files') {
			this.side = which;
			return this.layout.showSide(true);
		}
		this.panel.open(which === 'output' ? which : `strdltn.${which}`);
		this.layout.showPanel(true);
	}

	private showSide(side: 'browser' | 'files'): void {
		const same = this.side === side && this.layout.sideShown;
		this.side = side;
		this.layout.showSide(!same);
	}

	/** After every change of what is shown, and of a size. */
	private arranged(): void {
		// The layout calls this while it is made, before the parts it needs are.
		if (!this.running) return;
		const { sideShown, panelShown, part: filled } = this.layout;
		const browser = sideShown && this.side === 'browser';
		this.sideTitle.textContent = this.side === 'browser' ? 'strdltn: Browser' : 'Files';
		this.sideActions.hidden = this.browser.hidden = !browser;
		this.files.root.hidden = this.files.buttons.hidden = browser;
		this.views.setShown(this.browser.querySelector<HTMLElement>('.view') ?? undefined, browser);
		this.host.post({ type: 'sight', view: BROWSER, visible: browser });
		for (const name of ['browser', 'files']) this.rail.get(name)?.classList.toggle('active', sideShown && this.side === name);
		this.rail.get('panel')?.classList.toggle('active', panelShown);
		this.panel.setShown(panelShown);
		this.phone?.shown(filled === 'side' ? this.side : filled === 'panel' ? (this.panel.inFront.replace('strdltn.', '') as PhonePart) : 'song');
	}

	private reveal(view: string, focus: boolean): void {
		// Play shows the Faders without taking the focus. On a small page they would cover the song.
		if (this.layout.small && !focus && view !== 'output') return;
		if (view === BROWSER || view === 'files') {
			this.side = view === BROWSER ? 'browser' : 'files';
			this.layout.showSide(true);
			if (focus) this.views.focus(this.views.named(BROWSER));
		} else if (this.panel.has(view)) {
			this.panel.open(view);
			this.layout.showPanel(true);
			if (focus) this.panel.focus();
		}
	}

	// ---- what the user does

	private key(event: KeyboardEvent): void {
		if (event.key === 'F1' || (event.key.toLowerCase() === 'p' && event.shiftKey && (event.ctrlKey || event.metaKey))) {
			event.preventDefault();
			return void this.palette();
		}
		if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
			event.preventDefault();
			if (this.tabs.activeTab?.unsaved) return this.host.run('strdltn.saveSong');
			this.host.post({ type: 'flush' });
			return this.status.say('Your files are saved by themselves, in this browser.');
		}
		if (document.querySelector('dialog[open]')) return;
		const undo = undoKey(event);
		if (undo && !document.activeElement?.closest('.cm-content, input, textarea')) {
			event.preventDefault();
			return this.host.run(`strdltn.song.${undo}`);
		}
		const command = this.actions.forKey(event);
		// Play is a click inside the page of the song, and Tab stays a way through the fields of another view.
		const inSong = this.tabs.songRoot?.contains(document.activeElement) || document.activeElement === document.body;
		// The keys of the code (Ctrl+D selects the next match) are the clips' own keys in the Arrangement and the Session.
		if (command?.startsWith('strdltn.editor.') && document.activeElement?.closest('.viewport-song')) return;
		if (command && (event.key !== 'Tab' || inSong)) {
			event.preventDefault();
			event.stopPropagation();
			return this.host.run(command);
		}
		if (event.key === 'Enter' && event.ctrlKey && !inSong) this.host.run('strdltn.play');
	}

	private async palette(): Promise<void> {
		const commands = this.actions.commands();
		const items = commands.map(({ title, key, command }) => ({ label: title, ...(key ? { description: key } : {}), detail: command }));
		const at = await this.prompts.pick(items, 'Commands', 'What do you want to do?');
		if (at !== undefined) this.host.run(commands[at]!.command);
	}

	private settings(): void {
		openSettings(this.actions, (key, value) => this.host.post({ type: 'setting', key, value }));
	}

	private async share(): Promise<void> {
		const text = this.tabs.activeTab?.kind === 'song' ? await this.host.ask('strdltn.web.activeText') : undefined;
		const own = await this.host.ask('strdltn.web.ownSamples');
		openShare(typeof text === 'string' ? text : undefined, Array.isArray(own) ? own.map(String) : [], (song) => this.host.post({ type: 'song', ...sharedSong(song) }));
	}

	private address(): void {
		const { song, problem } = fromAddress();
		if (song) this.host.post({ type: 'song', ...song });
		if (problem) void this.prompts.notice(problem, 'error');
	}

	private midi(): void {
		if (!PageMidi.here) return;
		const sign = this.status.own('$(midi) MIDI', 'Click to connect your MIDI devices', () => void midi.open());
		const midi = new PageMidi(this.host, (state) => {
			sign.classList.toggle('on', state === 'open');
			sign.title = state === 'open' ? 'MIDI is connected' : 'The browser did not allow MIDI for this page';
		}, () => this.actions.setting('strdltn.experimental.controlSurfaces') === true);
		// The settings are there by then: with control surfaces on, more is asked for.
		this.host.on('ready', () => void midi.openIfAllowed());
	}

	// ---- small services for the host

	private external(url: string): void {
		// Too long after the click the browser holds a new tab back: a click on the notice opens it.
		if (navigator.userActivation?.isActive !== false) window.open(url, '_blank', 'noopener');
		else void this.prompts.notice(`Open ${new URL(url).host}?`, 'info', ['Open']).then((yes) => yes === 0 && window.open(url, '_blank', 'noopener'));
	}

	private download(name: string, data: Blob): void {
		const link = Object.assign(el('a'), { href: URL.createObjectURL(data), download: name });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
		this.status.say(`${name} is in your downloads.`);
	}

	/** Two tabs would write the same files over each other. */
	private onlyOnce(): void {
		void navigator.locks?.request('strdltn', { ifAvailable: true }, (lock) => {
			if (lock) return new Promise(() => undefined);
			return this.prompts.notice('This page is open in another tab too. Both write the same files, so work in one of them.', 'warning').then(() => undefined);
		});
	}

	private failed(problem: string): void {
		const place = document.querySelector('.starting');
		if (place) place.textContent = `The editor did not start: ${problem}`;
		else void this.prompts.notice(problem, 'error');
	}
}

new WebEditor().start();
