// The web editor: the Browser, the songs and the panel of the extension in one page, with nothing to install. The
// extension's host code runs in a worker (src/host/web), and the files are in the browser's storage.
import '../shared/tokens.css';
import '../ui/fonts/inter.css';
import './theme.css';
import './page.css';
import './neonKey.css';
import './phone.css';
import './pushSplit.css';
import './git/git.css';
import { closePages } from './dialog';
import { el } from '../ui/dom';
import { showMenuUnder } from '../ui/menu';
import { Actions } from './actions';
import { Back } from './back';
import { countVisit } from './countVisit';
import { App } from './app/app';
import type { DockView } from './dock';
import { FilesView } from './filesView';
import { Frame, type PageView } from './frame';
import { startGit } from './git/start';
import { Host } from './host';
import { doubleTaps } from './doubleTap';
import { undoKey } from './keys';
import { layoutMenu } from './layoutMenu';
import { longPressMenus } from './longPress';
import { PageMidi } from './midi';
import { outputView } from './output';
import { Phone, type PhonePart } from './phone';
import { showBarsNearPointer } from './scrollBars';
import { Prompts } from './prompts';
import { Rail, type RailKey } from './rail';
import { redraw } from './redraw';
import { openSettings } from './settingsDialog';
import { openShare } from './shareDialog';
import { initView } from './initView';
import { canFill, fillScreen, PushSplit } from './pushSplit';
import { PushDisplay } from './pushDisplay';
import { StatusBar } from './statusBar';
import { Tabs } from './tabs';
import { Views } from './views';
import { cameFromRelay, fromAddress, fromLightEditor, sharedSong, taken } from './visit';
import { VisualsPanel } from './visualsPanel';

const BROWSER = 'strdltn.browser';
/** From the start of the page, and the fade after it (page.css). */
const LOGO_MS = 1200;
const FADE_MS = 400;
const CONNECT = 'Click to connect your MIDI devices';
const PUSH_COMMAND = 'strdltn.virtualSurface';
/** The view that command opens. */
const PUSH_VIEW = 'strdltn.virtualSurface';
const CODE_KEYS = /^strdltn\.(editor\.|view\.(back|forward)$)/;
const PANEL: readonly DockView[] = ['strdltn.devices', 'strdltn.mixer', 'strdltn.visuals', 'output'];
/** The context keys that are true while a view is in a tab of its own. */
const AWAY: Readonly<Record<string, DockView>> = { 'strdltn.devicesFloating': 'strdltn.devices', 'strdltn.mixerFloating': 'strdltn.mixer' };
/** The Arrangement and the Session beside the code: the song's page draws in them. */
const BESIDE = ['arrangement', 'session'] as const;
const dockViewOf = (view: string): DockView | undefined => (view === BROWSER ? 'browser' : view === 'files' ? view : PANEL.find((one) => one === view));
const part = (name: string) => document.querySelector<HTMLElement>(`.${name}`)!;

class WebEditor {
	private readonly host = new Host((problem) => this.failed(problem));
	private readonly actions = new Actions(this.host);
	private readonly prompts = new Prompts(this.host);
	private readonly status = new StatusBar(this.host, part('status'));
	private readonly app = new App(this.host, this.status, this.prompts, () => this.actions.value('strdltn.playing') === true);
	private readonly views = new Views(this.host, (mounted, root) => this.place(mounted, root), (problem) => void this.prompts.notice(`A view did not load. ${problem}`, 'error'));
	private readonly frame: Frame = new Frame({ shell: part('shell'), into: part('dock'), fill: (place, view) => this.fillHead(place, view), changed: () => this.arranged() });
	private readonly tabs = new Tabs(this.host, this.views, this.actions, this.frame.pane('song'));
	private readonly visuals = new VisualsPanel((key, value) => this.host.post({ type: 'setting', key, value }));
	private readonly files = new FilesView(this.host, () => this.frame.showSong());
	private readonly beside = new Map(BESIDE.map((view) => [view, el('div', 'view view-webview vscode-dark')]));
	private besideShown = '';
	/** The strip on top of the song: over the views, or in the bar of a phone. The song's page draws in it. */
	private readonly strip = el('div', 'strip-place');
	private stripShown: string | undefined;
	private readonly rail = new Rail(part('rail'), part('shell'));
	private running = false;
	/** The tab in front. */
	private front: number | undefined;
	private phone: Phone | undefined;
	/** The view the address asks for. */
	private readonly first = initView(location);
	/** A Push in the other half of the page. */
	private readonly push = new PushSplit({ changed: (on) => this.pushChanged(on), started: () => void this.openMidi() });
	/** The place for the waves of the parts, which the page of the Push draws. */
	private readonly waves = el('div', 'view view-surface vscode-dark');
	private wavesShown: boolean | undefined;
	private openMidi: () => Promise<void> = async () => undefined;
	private readonly back = new Back(() => this.frame.small, () => this.shownPart);

	start(): void {
		showBarsNearPointer();
		this.drawRail();
		this.strip.append(el('div', 'view view-webview vscode-dark'));
		this.frame.pane('files').append(this.files.root);
		this.frame.pane('strdltn.visuals').append(this.visuals.root);
		this.frame.pane('output').append(outputView(this.host));
		for (const [view, root] of this.beside) this.frame.pane(view).append(root);
		this.frame.pane('waves').append(this.waves);
		this.tabs.tools.addEventListener('click', (event) => this.frame.act(event));
		this.actions.watch(() => this.frame.drawHeads());
		this.listen();
		this.midi();
		this.phone = this.drawPhone();
		longPressMenus(part('shell'));
		doubleTaps(part('shell'));
		if (this.first === 'push') this.push.welcome();
		const fromRelay = cameFromRelay();
		const { song, problem } = fromAddress();
		const light = fromLightEditor();
		void countVisit(song?.text);
		this.host.post({ type: 'start', base: new URL('.', document.baseURI).href, songs: [light, song].filter((one) => one !== undefined), ...(this.frame.small && !this.push.on ? { opensIn: 'session' as const } : {}) });
		if (problem) void this.prompts.notice(problem, 'error');
		this.host.on('ready', () => startGit({ host: this.host, prompts: this.prompts, files: this.files, phone: this.phone! }, fromRelay));
		this.onlyOnce();
	}

	private listen(): void {
		const { host } = this;
		host.on('ready', ({ fresh }) => {
			this.running = true;
			taken();
			this.started();
			// The host registers its views in the same turn, so they are there when this arrives.
			this.arranged();
			if (this.push.on) this.host.run(PUSH_COMMAND);
			else if (this.first) this.phone?.openIn(this.first === 'push' ? 'code' : this.first);
			else if (fresh && this.frame.small) this.phone?.openIn('session');
			void this.app.keepFiles();
		});
		host.on('failed', ({ message }) => this.failed(message));
		host.on('settings', ({ values }) => this.visuals.settings(values));
		host.on('reveal', ({ view, focus }) => this.reveal(view, focus));
		host.on('tabs', ({ active }) => {
			if (active !== this.front) {
				closePages();
				this.frame.showSong();
			}
			this.front = active;
		});
		host.on('context', ({ key, value }) => {
			const view = AWAY[key];
			if (view) this.frame.setAway(view, !!value);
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

	/** The logo stays long enough to be seen, also when the page is quick. */
	private started(): void {
		const logo = part('starting');
		const go = () => {
			logo.classList.add('gone');
			setTimeout(() => logo.remove(), FADE_MS);
		};
		setTimeout(go, Math.max(0, LOGO_MS - performance.now()));
	}

	private place(mounted: Parameters<Tabs['place']>[0], root: HTMLElement): void {
		if (this.push.on && mounted.view === PUSH_VIEW) return this.showPush(root);
		// The Devices or the Faders in a tab of their own come as a panel.
		const view = mounted.place === 'view' ? dockViewOf(mounted.view) : undefined;
		if (view) this.frame.pane(view).replaceChildren(root);
		else this.tabs.place(mounted, root);
		if (mounted.place === 'song') {
			this.visuals.watch(root);
			this.besideShown = '';
			this.stripShown = undefined;
		}
		this.arranged();
	}

	// ---- the parts of the page

	private drawRail(): void {
		const { rail } = this;
		part('rail').addEventListener('click', closePages, true);
		rail.add('browser', 'Browser', () => this.frame.toggle('browser'));
		rail.add('files', 'Files', () => this.frame.toggle('files'));
		rail.add('panel', 'Devices, Faders and Visuals', () => this.frame.toggleAll(PANEL));
		rail.add('layout', 'Layout: views side by side, saved layouts, reset', () => showMenuUnder(rail.place('layout')!, layoutMenu(this.frame, this.prompts, rail)));
		rail.space();
		for (const { key, label, run } of this.services()) rail.add(key, label, run);
	}

	/** What the page does beside its views: at the foot of the rail, and in a phone's list. */
	private services(): { key: RailKey; icon: string; label: string; run: () => void }[] {
		// A server that asks for a sign-in says where the way out is.
		const out = document.querySelector<HTMLMetaElement>('meta[name=sign-out]')?.content;
		return [
			{ key: 'push', icon: 'layout-grid', label: 'Push: a virtual Push beside the song', run: () => this.openPush() },
			{ key: 'share', icon: 'share', label: 'Share the song as a link', run: () => void this.share() },
			{ key: 'manual', icon: 'text', label: 'Manual', run: () => this.host.post({ type: 'file', request: { action: 'open', path: 'help/USERMANUAL.md' } }) },
			{ key: 'settings', icon: 'gear', label: 'Settings', run: () => this.settings() },
			...(out ? [{ key: 'sign-out' as const, icon: 'sign-out', label: 'Sign out', run: () => location.assign(out) }] : []),
		];
	}

	private openPush(): void {
		this.push.open();
		const open = this.views.named(PUSH_VIEW);
		if (open) this.showPush(open);
		else this.host.run(PUSH_COMMAND);
	}

	private showPush(root: HTMLElement): void {
		this.push.show(root);
		this.views.setShown(root, true);
		this.tabs.putAway(PUSH_VIEW);
		this.wavesShown = undefined;
		this.arranged();
	}

	private pushChanged(on: boolean): void {
		// It would go on to draw where nobody looks.
		if (!on) this.tabs.closeView(PUSH_VIEW);
		this.frame.setSplit(on);
	}

	private drawPhone(): Phone {
		const { host, actions, tabs, status, prompts, frame } = this;
		return new Phone(
			{
				host,
				actions,
				tabs,
				status,
				prompts,
				get small() {
					return frame.small;
				},
				show: (which) => this.fill(which),
				entries: [
					...this.services().map(({ key, icon, label, run }) => ({ label: `$(${icon}) ${label}`, run, opens: key === 'settings' })),
					...(canFill() ? [{ label: '$(maximize) Full screen', run: fillScreen }] : []),
				],
				palette: () => void this.palette(),
				back: this.back,
				evaluate: () => {
					this.push.type(false);
					host.run('strdltn.play');
				},
				full: () => this.push.close(),
				push: () => this.push.type(false),
			},
			part('shell'),
		);
	}

	/** The part that fills the page: on a large one the song, with the others beside it. */
	private get shownPart(): PhonePart {
		return this.frame.small ? (this.frame.part.replace('strdltn.', '') as PhonePart) : 'song';
	}

	/** On a phone one part fills the page. */
	private fill(which: PhonePart): void {
		this.frame.open(which === 'devices' || which === 'mixer' || which === 'visuals' ? `strdltn.${which}` : which);
	}

	/** The buttons of a view in its head. */
	private fillHead(place: HTMLElement, view: PageView): void {
		if (view === 'files') place.replaceChildren(this.files.buttons);
		else if (view === 'browser' || (view !== 'waves' && PANEL.includes(view))) this.actions.fill(place, view === 'browser' ? BROWSER : view);
		else place.replaceChildren();
	}

	/** After every change of what is shown, and of a size. */
	private arranged(): void {
		// The frame calls this while the page is made, before the parts it needs are.
		if (!this.running) return;
		const { frame, host, views } = this;
		// The Devices last: a control surface shows the view that came last.
		for (const view of ['browser', 'strdltn.mixer', 'strdltn.devices'] as const) {
			const shown = frame.shows(view);
			views.setShown(frame.pane(view).querySelector<HTMLElement>('.view') ?? undefined, shown);
			// The Push has them on its display, so what they read has to go on.
			const read = shown || (this.push.on && view !== 'browser');
			host.post({ type: 'sight', view: view === 'browser' ? BROWSER : view, visible: read });
		}
		this.visuals.setShown(frame.shows('strdltn.visuals'));
		for (const name of ['browser', 'files'] as const) this.rail.light(name, frame.shows(name));
		this.rail.light('panel', PANEL.some((view) => frame.shows(view)));
		redraw(this.tabs.tools, frame.small ? [] : frame.tools('song'));
		this.showBeside();
		this.showStrip();
		this.showWaves();
		this.phone?.shown(this.shownPart);
	}

	/** Tells the song's page which of its places are in sight. */
	private showBeside(): void {
		const shown = [...this.beside].filter(([view]) => this.frame.shows(view));
		const names = shown.map(([view]) => view).join();
		if (names === this.besideShown || !this.tabs.songRoot) return;
		this.besideShown = names;
		this.tabs.tellSong({ type: 'places', places: { panes: Object.fromEntries(shown) } });
	}

	/** The Push reads the sound of every part only while somebody looks at it. */
	private showWaves(): void {
		const shown = this.push.on && this.frame.shows('waves');
		if (shown === this.wavesShown) return;
		this.wavesShown = shown;
		this.views.tellNamed(PUSH_VIEW, { type: 'waves', ...(shown ? { into: this.waves } : {}) });
	}

	private showStrip(): void {
		const phone = this.frame.small;
		const line = this.phone?.placeBar.root;
		const over = phone ? this.phone?.path : this.tabs.path;
		if (line && over && line.parentElement !== over) over.prepend(line);
		const place = phone ? part('phone-top') : part('shell');
		if (this.strip.parentElement !== place) place.prepend(this.strip);
		if (this.stripShown === String(phone) || !this.tabs.songRoot) return;
		this.stripShown = String(phone);
		this.tabs.tellSong({ type: 'places', places: { strip: { root: this.strip.firstElementChild, phone } } });
	}

	private reveal(name: string, focus: boolean): void {
		// Play shows the Faders without taking the focus. On a small page they would cover the song.
		if (this.frame.small && !focus && name !== 'output') return;
		const view = dockViewOf(name);
		if (!view) return;
		this.frame.open(view);
		if (focus) this.views.focus(this.frame.pane(view).querySelector<HTMLElement>('.view') ?? undefined);
	}

	// ---- what the user does

	private key(event: KeyboardEvent): void {
		if (event.key === 'Escape' && this.frame.isFull && !document.querySelector('dialog[open], .menu, .clip-window:not([hidden])')) {
			event.preventDefault();
			return this.frame.fullOf(undefined);
		}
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
		// Play is a click inside the page of the song.
		const inSong = this.tabs.songRoot?.contains(document.activeElement) || document.activeElement === document.body;
		// The keys of the code (Ctrl+D selects the next match, Alt+Right goes on to where the cursor was) are the clips' own keys in the
		// Arrangement, the Session and the clip editor.
		if (command && CODE_KEYS.test(command) && document.activeElement?.closest('.viewport-song, .clip-window')) return;
		if (command) {
			event.preventDefault();
			event.stopPropagation();
			return this.host.run(command);
		}
		if (event.key === 'Enter' && event.ctrlKey && !inSong) this.host.run('strdltn.play');
	}

	private async palette(): Promise<void> {
		const commands = this.actions.commands();
		const items = commands.map(({ title, key }) => ({ label: title.replace(/^strdltn:? /, ''), ...(key ? { description: key } : {}) }));
		const at = await this.prompts.pick(items, 'Commands', 'What do you want to do?');
		if (at !== undefined) this.host.run(commands[at]!.command);
	}

	private settings(): void {
		openSettings(this.actions, (key, value) => this.host.post({ type: 'setting', key, value }));
	}

	private async share(): Promise<void> {
		const text = this.tabs.activeTab?.kind === 'song' ? await this.host.ask('strdltn.web.activeText') : undefined;
		const own = await this.host.ask('strdltn.web.ownSamples');
		const shared = typeof text === 'string' ? { text, own: Array.isArray(own) ? own.map(String) : [], goTo: (offset: number) => this.host.run('strdltn.web.goTo', offset) } : undefined;
		openShare(shared, (song) => this.host.post({ type: 'song', ...sharedSong(song) }));
	}

	private address(): void {
		const { song, problem } = fromAddress();
		if (song) {
			this.host.post({ type: 'song', ...song });
			void this.prompts.notice('This song came in a link. A song is a program and can read the files you keep on this page: play it only if you trust who sent it.');
		}
		if (problem) void this.prompts.notice(problem, 'error');
	}

	private midi(): void {
		if (!PageMidi.here) return;
		const sign = this.status.own('$(midi) MIDI', CONNECT, () => void (midi.on ? midi.letGo() : midi.open()));
		const midi = new PageMidi(this.host, (state) => {
			sign.classList.toggle('on', state === 'open');
			sign.title = { open: 'MIDI is connected. Click to let all devices go, for another program', closed: CONNECT, refused: 'The browser did not allow MIDI for this page' }[state];
		}, () => this.actions.setting('strdltn.experimental.controlSurfaces') === true);
		const screen = this.status.own('Push screen', 'Click to show your song on the screen of your Push', () => void display.ask());
		screen.hidden = true;
		const display = new PushDisplay(this.host, (on) => {
			screen.hidden = !on;
			// This page has no line at the bottom for the sign.
			if (on && this.push.on) void this.prompts.notice('A Push is connected. Show your song on its screen too?', 'info', ['Connect the screen']).then((yes) => (yes === 0 ? display.ask() : undefined));
		});
		this.openMidi = () => midi.open();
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
		if (place && !this.running) place.textContent = `The editor did not start: ${problem}`;
		else void this.prompts.notice(problem, 'error');
	}
}

new WebEditor().start();
