// The page of the Browser: search and place on top, the list, and the picked sound at the foot. A wide page has the tree
// of places beside the list; a narrow one walks through them in the list itself. See "Browser" in doc/ARCHITECTURE.md.
import type { FromBrowser, ToBrowser } from '../shared/browser.ts';
import { withRecent } from '../shared/picks.ts';
import { emptyOf } from '../shared/places.ts';
import { el, type VsCodeApi } from '../ui/dom.ts';
import { showMenu } from '../ui/menu.ts';
import { closePopover } from '../ui/popover.ts';
import { isTouch } from '../ui/touch.ts';
import type { App, Row } from './app.ts';
import { Details, colorDots } from './details.ts';
import { editTags, renameColor, saveSearch } from './dialogs.ts';
import { activeFilters, FilterPop } from './filterPop.ts';
import { Head } from './head.ts';
import { ImportSheet } from './importSheet.ts';
import { itemMenu } from './itemMenu.ts';
import { List } from './list.ts';
import { Listening } from './listening.ts';
import { Model, type Saved } from './model.ts';
import { Picks } from './picks.ts';
import { Player } from './player.ts';
import { setPreviewLevel } from './preview.ts';
import { Splitter } from './splitter.ts';
import { Tree } from './tree.ts';
import { WayBack } from './wayBack.ts';

/** Two columns only where both can show names. Not on a phone held sideways, which has no height for a tree. */
const WIDE = 440;
const LOW = 400;

export class BrowserPage implements App {
	readonly model: Model;
	readonly sound: Listening;
	readonly list: List;
	private readonly head: Head;
	private readonly filter: FilterPop;
	private readonly pills = el('div', 'active-tags');
	private readonly tree: Tree;
	private readonly picks: Picks;
	private readonly player: Player;
	private readonly details: Details;
	private readonly splitter: Splitter;
	private readonly wayBack: WayBack;
	private readonly importer: ImportSheet;
	private readonly chipsOpen: Set<string>;
	private detailsOpen: boolean;
	/** The ids of the sounds added last. */
	private recent: readonly string[];

	constructor(
		private readonly root: HTMLElement,
		private readonly vscode: VsCodeApi<FromBrowser>,
	) {
		const saved = (vscode.getState() as Saved | undefined) ?? {};
		this.chipsOpen = new Set(saved.chipsOpen ?? []);
		this.detailsOpen = saved.details ?? false;
		this.recent = saved.recent ?? [];
		this.model = new Model(saved, { post: this.post, changed: (fresh) => this.draw(fresh) });
		this.sound = new Listening({ post: this.post, changed: () => this.drawPlaying() });
		this.head = new Head(this, { toggleFilter: () => this.showFilter(!this.filter.isOpen), saveSearch: () => saveSearch(this) });
		this.filter = new FilterPop(this, { chipsOpen: this.chipsOpen, keep: () => this.keep(), close: () => this.showFilter(false), renameColor: (color) => renameColor(this, color) });
		this.tree = new Tree(this);
		this.picks = new Picks(this, () => this.recent);
		this.list = new List(this, { empty: () => this.empty(), picked: () => this.drawPicked() });
		this.player = new Player(this, { detailsOpen: () => this.detailsOpen, toggleDetails: () => this.showDetails(!this.detailsOpen) });
		this.details = new Details(this, () => editTags(this));
		this.splitter = new Splitter(this.tree.root, saved.splitRatio, () => this.keep());
		this.wayBack = new WayBack(root, () => this.model.back());
		this.importer = new ImportSheet(this, root);
		this.mount();
	}

	private mount(): void {
		// Nothing shows before the host sent the items.
		this.root.hidden = true;
		const main = el('div', 'main');
		main.append(this.picks.root, this.list.root, this.details.root, this.player.root);
		const columns = el('div', 'columns');
		columns.append(this.tree.root, this.splitter.root, main);
		this.head.root.append(this.pills, this.filter.root);
		this.root.append(this.head.root, columns);
		new ResizeObserver(() => this.measure()).observe(this.root);
		document.addEventListener('keydown', (event) => this.key(event));
		document.addEventListener('mouseup', (event) => this.sideButton(event));
	}

	post = (message: FromBrowser): void => {
		this.vscode.postMessage(message);
		if (message.type !== 'insert') return;
		this.recent = withRecent(this.recent, message.id);
		this.keep();
	};

	private keep(): void {
		this.vscode.setState({ tree: [...this.model.tree], chipsOpen: [...this.chipsOpen], history: this.model.historyState, splitRatio: this.splitter.ratio, details: this.detailsOpen, recent: [...this.recent] } satisfies Saved);
	}

	// ---- drawing

	draw(fresh = false): void {
		const { model } = this;
		this.keep();
		model.refresh();
		this.root.classList.toggle('swapping', !!model.swap);
		this.head.draw(this.filter.isOpen);
		this.pills.replaceChildren(...activeFilters(this));
		this.pills.hidden = !this.pills.childElementCount;
		if (this.filter.isOpen) this.filter.draw();
		if (model.wide) this.tree.draw();
		this.picks.draw();
		this.list.build(fresh);
		this.drawPicked();
		this.list.draw();
		this.wayBack.at(model.depth);
		this.report();
	}

	private drawPicked(): void {
		this.player.draw();
		this.details.draw(this.detailsOpen);
	}

	private drawPlaying(): void {
		this.list.draw();
		this.player.drawPlaying();
	}

	/** What the page shows now, for the integration test. */
	private report(): void {
		const { model, list, filter } = this;
		this.post({ type: 'state', filter: model.filter, results: model.found.items.length, rows: list.rows.length, places: model.places?.length ?? 0, chips: filter.shown, filterOpen: filter.isOpen, activeTags: this.pills.childElementCount });
	}

	private empty(): HTMLElement {
		const { filter, items, everywhere, path } = this.model;
		const { text, offer } = emptyOf(filter, items, everywhere.items.length, path);
		const box = el('div', 'empty', text);
		if (offer) box.appendChild(el('button', 'chip', offer.label)).addEventListener('click', () => this.model.change(offer.to));
		return box;
	}

	private measure(): void {
		const { clientWidth, clientHeight } = this.root;
		const wide = clientWidth >= WIDE && clientHeight >= LOW;
		this.root.classList.toggle('wide', wide);
		this.root.classList.toggle('low', clientHeight < LOW);
		if (wide === this.model.wide) return this.list.draw();
		this.model.wide = wide;
		this.draw();
	}

	// ---- what opens and closes

	private showFilter(open: boolean): void {
		this.filter.root.hidden = !open;
		if (open) this.filter.draw();
		this.head.draw(open);
		this.list.draw();
		this.report();
	}

	private showDetails(open: boolean): void {
		this.detailsOpen = open;
		this.keep();
		this.drawPicked();
	}

	menu(row: Row, { clientX, clientY }: { clientX: number; clientY: number }): void {
		if (row.type !== 'place') return void showMenu(clientX, clientY, itemMenu(this, row, { colors: colorDots(this, closePopover), editTags: () => editTags(this) }));
		const { saved } = row.place;
		showMenu(clientX, clientY, [
			{ label: 'Open', run: () => this.model.go(row.place.to) },
			...(saved ? [{ label: `Delete "${saved}"`, run: () => this.post({ type: 'deleteSearch', name: saved }) }] : []),
		]);
	}

	importPack = (): void => this.importer.open();

	focusSearch(): void {
		this.head.focus();
	}

	private key(event: KeyboardEvent): void {
		const ctrl = event.ctrlKey || event.metaKey;
		const run = ctrl
			? { f: () => this.focusSearch(), '[': () => this.model.back(), ']': () => this.model.forward() }[event.key.toLowerCase()]
			: event.altKey && !event.shiftKey
				? { ArrowLeft: () => this.model.back(), ArrowRight: () => this.model.forward() }[event.key]
				: undefined;
		if (run) {
			event.preventDefault();
			return run();
		}
		if (event.key !== 'Escape') return;
		if (this.model.swap) this.post({ type: 'hotSwapEnd', keep: false });
		else if (this.filter.isOpen) this.showFilter(false);
	}

	/** The side buttons of a mouse. */
	private sideButton(event: MouseEvent): void {
		if (event.button !== 3 && event.button !== 4) return;
		event.preventDefault();
		if (event.button === 3) this.model.back();
		else this.model.forward();
	}

	// ---- the host

	hear(message: ToBrowser): void {
		const { model } = this;
		switch (message.type) {
			case 'init':
				this.root.hidden = false;
				setPreviewLevel(message.previewLevel);
				return model.start(message);
			case 'items':
				model.items = message.items;
				model.keeps = !!message.keeps;
				this.importer.itemsCame();
				return this.draw();
			case 'user':
				model.user = message.user;
				return this.draw();
			case 'preview':
				model.preview = message.on;
				return this.draw();
			case 'nativeRunning':
				model.nativeRunning = new Set(message.ids);
				return this.draw();
			case 'flashEnabled':
				model.flashEnabled = message.on;
				return this.draw();
			case 'previewLevel':
				return setPreviewLevel(message.level);
			case 'packAnswer':
				return this.importer.answered(message);
			case 'packOpen':
				return this.importPack();
			case 'focusSearch':
				return this.focusSearch();
			case 'playPreview':
				return this.sound.run(message.plan);
			case 'stopPreview':
				return this.sound.stop();
			case 'filter':
				return model.setFromHost(message.filter);
			case 'hotSwap':
				return this.hotSwap(message.swap);
			case 'rename':
				// A new track: the field would bring up the keyboard of the screen. Rename in the row's menu does so on request.
				return isTouch() ? void this.list.moveTo(message.id) : this.list.startRename(message.id);
			case 'stage':
				return this.stage(message);
		}
	}

	/** Hot-swap starts, steps or ends: the list is the sounds to swap in, with the keyboard on it. */
	private hotSwap(swap: Extract<ToBrowser, { type: 'hotSwap' }>['swap']): void {
		if (swap) {
			closePopover();
			this.filter.root.hidden = true;
		}
		const started = !!swap !== !!this.model.swap;
		this.model.swap = swap;
		this.draw(started);
		if (!swap) return;
		if (!swap.current || !this.list.moveTo(swap.current)) {
			this.list.unpick();
			this.draw();
		}
		this.list.root.focus();
	}

	/** A row selected, with its details or its menu open, as the host asks: for the pictures of the docs. */
	private stage(message: Extract<ToBrowser, { type: 'stage' }>): void {
		if (message.filterOpen !== undefined) this.showFilter(message.filterOpen);
		if (message.details !== undefined) this.showDetails(message.details);
		if (!message.select) return this.report();
		if (!this.list.moveTo(message.select)) {
			// Among its places: all of them in one list, then.
			this.model.change({ whole: true });
			this.list.moveTo(message.select);
		}
		if (message.menu) this.list.openMenuHere();
		this.report();
	}
}
