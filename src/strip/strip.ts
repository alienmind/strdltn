// The strip: one row on top of the song with its views, the transport, the tempo and the tools of the view in sight. What
// does not fit goes into the menu at its end, group by group (src/shared/strip.ts), so nothing is cut or scrolls away.
// The song's page draws it: above the code in VS Code, and in the places the web page gives it.
import type { ControlsState, FromControls } from '../shared/controls.ts';
import { foldOrder, foldsNeeded, type FromStrip, type StripFold } from '../shared/strip.ts';
import type { PageMode } from '../shared/viewHistory.ts';
import { el } from '../ui/dom.ts';
import { closePopover, isOpen, openPopover, placeUnder } from '../ui/popover.ts';
import '../ui/menu.css';
import { createBeatHud } from './beatHud.ts';
import { createBpmControl } from './bpmControl.ts';
import './controls.css';
import { createQuantizeControl } from './quantizeControl.ts';
import { createRecordControl } from './recordControls.ts';
import { createLengthControl } from './songLength.ts';
import { createScaleControl } from './songScale.ts';
import './strip.css';
import { automationButtons, historyButtons, iconButton, midiButtons, playButtons, recordButton, renderButtons } from './transport.ts';

/** A place this narrow has room for two buttons side by side. */
const NARROW = 130;

type Post = (message: FromControls) => void;
type Show = (state: ControlsState) => void;

const VIEWS: readonly { mode: PageMode; icon: 'session' | 'arrangement' | 'code'; word: string; title: string }[] = [
	{ mode: 'session', icon: 'session', word: 'Clips', title: 'Clips: the clips of each part, a row per scene (Ctrl+Alt+S)' },
	{ mode: 'arrangement', icon: 'arrangement', word: 'Arrange', title: 'Arrangement: the song on a timeline (Ctrl+Alt+A)' },
	{ mode: 'strudel', icon: 'code', word: 'Code', title: 'Code: the song as it is written' },
];

export class Strip {
	/** The tools of the view in sight go in here. */
	readonly tools = el('div', 'strip-tools');
	/** Back to Arrangement goes in here: at the end of the row, where it moves nothing when it comes and goes. On a phone in the menu: the row is full. */
	readonly back = el('div', 'strip-back');
	private readonly root = el('div', 'strip');
	private readonly row = this.root.appendChild(el('div', 'strip-row'));
	private readonly menu = el('div', 'menu strip-menu');
	private readonly folded = this.menu.appendChild(el('div', 'strip-folded'));
	private readonly views = new Map<PageMode, HTMLButtonElement>();
	private readonly groups = new Map<StripFold, HTMLElement>();
	/** Everything of the row, in its order: a group that comes back finds its place. */
	private readonly order: HTMLElement[];
	private readonly menuButton: HTMLButtonElement;
	private readonly shows: Show[] = [];
	private state: ControlsState = { known: false, playing: false };
	private foldedCount = 0;
	private phone = false;
	/** The menu was open when its button was pressed: the press closed it, and the click leaves it closed. */
	private wasOpen = false;

	constructor(private readonly post: (ask: FromStrip) => void) {
		this.root.setAttribute('role', 'toolbar');
		this.root.setAttribute('aria-label', 'Music Controls');
		this.viewButtons();
		this.group('play', playButtons, 'transport-pill');
		this.fold('record', recordButton, 'transport-pill');
		this.fold('automation', automationButtons, 'transport-pill');
		this.group('position', createBeatHud);
		this.fold('bpm', (into, send) => createBpmControl(into, send, () => this.state));
		this.fold('quantize', createQuantizeControl);
		this.fold('history', historyButtons, 'transport-pill');
		this.row.append(this.tools);
		this.groups.set('tools', this.tools);
		this.row.append(el('span', 'strip-gap'), this.back);
		this.menuButton = iconButton(this.row.appendChild(el('div', 'controls strip-group')), 'strip-more', 'More controls: length, scale, recording, MIDI and rendering', 'menu');
		this.order = [...this.row.children] as HTMLElement[];
		this.fillMenu();
		this.listen();
		const sizes = new ResizeObserver(() => this.fit());
		sizes.observe(this.root);
		sizes.observe(this.back);
	}

	/** Puts the strip first in `into`. A phone has the views in a bar of its own. */
	moveTo(into: HTMLElement, phone: boolean): void {
		closePopover();
		this.phone = phone;
		this.root.classList.toggle('phone', phone);
		if (phone) this.folded.append(this.back);
		else this.row.insertBefore(this.back, this.nextIn(this.row, this.back));
		into.prepend(this.root);
		// The page of the song makes room for a strip of its own.
		document.body.classList.toggle('with-strip', into === document.body);
		this.apply(0);
		this.fit();
	}

	show(state: ControlsState): void {
		this.state = state;
		for (const show of this.shows) show(state);
		this.root.classList.toggle('error', !!state.error);
		this.lightMenu();
	}

	get playing(): boolean {
		return this.state.playing;
	}

	/** The code is not what plays: Play says that it brings it. */
	setChanged(changed: boolean): void {
		this.root.classList.toggle('changed', changed);
	}

	setMode(mode: PageMode): void {
		for (const [view, button] of this.views) {
			button.classList.toggle('on', view === mode);
			button.setAttribute('aria-pressed', String(view === mode));
		}
		this.tools.hidden = this.back.hidden = mode === 'strudel';
		this.menu.classList.toggle('on-code', mode === 'strudel');
		this.fit();
	}

	// ---- the parts

	private readonly send: Post = (message) => this.post(message);

	private group(name: string, build: (into: HTMLElement, post: Post) => Show, look = ''): HTMLElement {
		const box = this.row.appendChild(el('div', `controls strip-group strip-${name}`));
		this.shows.push(build(look ? box.appendChild(el('div', look)) : box, this.send));
		return box;
	}

	private fold(name: StripFold, build: (into: HTMLElement, post: Post) => Show, look = ''): void {
		this.groups.set(name, this.group(name, build, look));
	}

	private viewButtons(): void {
		const box = this.row.appendChild(el('div', 'controls strip-group')).appendChild(el('div', 'transport-pill strip-views'));
		box.setAttribute('role', 'group');
		box.setAttribute('aria-label', 'Views of the song');
		for (const { mode, icon, word, title } of VIEWS) {
			const button = iconButton(box, 'strip-view', title, icon);
			button.append(el('span', 'word', word));
			button.dataset.view = icon;
			button.addEventListener('click', () => this.post({ type: 'view', mode }));
			this.views.set(mode, button);
		}
	}

	private fillMenu(): void {
		const section = (name: string, ...build: ((into: HTMLElement, post: Post) => Show)[]) => {
			this.menu.append(el('div', 'menu-head', name));
			const box = this.menu.appendChild(el('div', 'controls strip-section'));
			for (const one of build) this.shows.push(one(box, this.send));
		};
		section('Song', createLengthControl, (into, post) => {
			const showScale = createScaleControl(into, post);
			return (state) => showScale(state.scale, state.known);
		});
		section('Record into a clip', createRecordControl);
		section('MIDI', midiButtons);
		section('Render', renderButtons);
		this.menu.append(el('div', 'menu-sep'));
		const entry = (label: string, ask: FromStrip, className = '') => {
			const button = this.menu.appendChild(el('button', `menu-item ${className}`, label));
			button.addEventListener('click', () => {
				closePopover();
				this.post(ask);
			});
		};
		entry('Sections...', { type: 'open', what: 'sections' });
		entry('Collapse all parts', { type: 'foldParts', fold: true }, 'of-code');
		entry('Expand all parts', { type: 'foldParts', fold: false }, 'of-code');
		entry('Settings', { type: 'open', what: 'settings' });
	}

	private listen(): void {
		const inStrip = (node: Element | null) => this.root.contains(node) || this.menu.contains(node);
		for (const part of [this.root, this.menu]) {
			// A press leaves the keys with the code or the clips. A number being typed is written first, when its field loses them.
			part.addEventListener('mousedown', (event) => (event.target as Element).closest('button') && !inStrip(document.activeElement) && event.preventDefault());
			part.addEventListener('keydown', (event) => event.key === 'Escape' && closePopover());
		}
		this.menuButton.setAttribute('aria-expanded', 'false');
		this.menuButton.addEventListener('pointerdown', () => (this.wasOpen = isOpen(this.menu)));
		this.menuButton.addEventListener('click', () => {
			if (!this.wasOpen) this.openMenu();
			this.wasOpen = false;
		});
	}

	private openMenu(): void {
		// Beside the strip, not in it: the strip is under the views' own windows, the menu over them.
		this.root.after(this.menu);
		openPopover(this.menu, () => {
			this.menuButton.setAttribute('aria-expanded', 'false');
			this.fit();
		}, this.phone ? 'Song controls' : undefined);
		this.menuButton.setAttribute('aria-expanded', 'true');
		// On a phone it fills the place of the views (strip.css).
		this.menu.removeAttribute('style');
		if (!this.phone) placeUnder(this.menu, this.menuButton.getBoundingClientRect(), 'end');
	}

	// ---- the width

	/** Folds what does not fit. Not under the hand: the menu is open, or a number is being typed. */
	private fit(): void {
		if (!this.row.clientWidth || isOpen(this.menu) || this.row.contains(document.activeElement?.closest('input, select') ?? null)) return;
		const all = foldOrder(this.phone).length;
		const narrow = this.root.clientWidth < NARROW;
		this.root.classList.toggle('narrow', narrow);
		const count = narrow ? all : foldsNeeded(this.foldedCount, all, (folded) => {
			this.apply(folded);
			return this.row.scrollWidth > this.row.clientWidth;
		});
		this.apply(count);
		this.lightMenu();
	}

	private apply(count: number): void {
		this.foldedCount = count;
		foldOrder(this.phone).forEach((name, at) => {
			const inMenu = at < count;
			if (name === 'words') return this.root.classList.toggle('no-words', inMenu);
			const box = this.groups.get(name);
			const into = inMenu ? this.folded : this.row;
			if (box && box.parentElement !== into) into.insertBefore(box, this.nextIn(into, box));
		});
	}

	private nextIn(into: HTMLElement, box: HTMLElement): HTMLElement | null {
		return this.order.slice(this.order.indexOf(box) + 1).find((one) => one.parentElement === into) ?? null;
	}

	/** A dot on the menu button: something in there is on. */
	private lightMenu(): void {
		const { midiMap, armed, rendering, recording, automation } = this.state;
		const hides = (name: StripFold) => this.groups.get(name)?.parentElement === this.folded;
		const on = midiMap || armed || rendering || (recording && hides('record')) || ((automation?.armed || automation?.overridden) && hides('automation'));
		this.menuButton.classList.toggle('dot', !!on);
	}
}
