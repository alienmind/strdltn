// The views of the page in their places. Each view has one element for good: only its position changes, so nothing loads
// again and the sound goes on. Where they are is a tree (dock.ts) that the user changes by dragging a view's name or a line, and
// that is kept for the next visit. On a phone one view fills the page and the tree waits.
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';
import { type Box, BROWSER_LEAST, type Dock, DOCK_VIEWS, type DockView, type Group, groupsOf, hideView, LAYOUTS, type Line, moveLine, moveView, place, type Placed, type Side, showView } from './dock';
import { type HeadFold, headFold } from './headFold';
import { iconHtml } from './icons';
import { keptLayouts } from './layouts';
import { redraw } from './redraw';

/** A view that fills a small page, and is in no layout of a large one. */
export type PageView = DockView | 'waves';

/** Where only one view fits: a phone, held either way. */
const SMALL = '(max-width: 760px), (max-height: 480px)';
/** A press that moves less than this is a click. */
const SLACK = 6;

export const VIEW_NAMES: Readonly<Record<PageView, string>> = {
	browser: 'Browser',
	files: 'Files',
	song: 'Song',
	arrangement: 'Arrangement',
	session: 'Clips',
	'strdltn.devices': 'strdltn::Devices',
	'strdltn.mixer': 'strdltn::Faders',
	'strdltn.visuals': 'strdltn::Visuals',
	output: 'Output',
	waves: 'Waves',
};

export interface FrameOptions {
	shell: HTMLElement;
	into: HTMLElement;
	/** The buttons of a view's title, drawn into `place`. */
	fill(place: HTMLElement, view: PageView): void;
	/** After every change of what shows. */
	changed(): void;
}

/** The views of one place, and the one in front. */
interface Shown {
	views: readonly PageView[];
	front: PageView;
}

interface Head {
	root: HTMLElement;
	names: HTMLElement;
	actions: HTMLElement;
	tools: HTMLElement;
	fold: HeadFold;
	front?: PageView;
}

export class Frame {
	readonly panes = new Map<PageView, HTMLElement>();
	private readonly layouts = keptLayouts();
	private dock: Dock = this.layouts.now;
	private full: DockView | undefined;
	/** The view that fills a small page. */
	private filled: PageView = 'song';
	/** Something else has the other half of the page. */
	private split = false;
	/** Views that are in a tab of the songs. */
	private readonly away = new Set<DockView>();
	private readonly heads: Head[] = [];
	private readonly lines: HTMLElement[] = [];
	private readonly mark = el('div', 'drop-mark');
	private readonly window = matchMedia(SMALL);
	private groups: { group: Group; box: Box }[] = [];

	constructor(private readonly options: FrameOptions) {
		for (const view of [...DOCK_VIEWS, 'waves'] as const) {
			const pane = options.into.appendChild(el('section', 'pane'));
			pane.dataset.view = view;
			this.panes.set(view, pane);
		}
		this.mark.hidden = true;
		options.into.append(this.mark);
		new ResizeObserver(() => this.draw()).observe(options.into);
		this.window.addEventListener('change', () => {
			if (!this.split) this.filled = 'song';
			this.update();
		});
		// A clip's window opens over the code, also from the Session in a place of its own.
		options.into.addEventListener('strdltn-clip', () => this.full && this.full !== 'song' && this.fullOf(undefined));
	}

	get small(): boolean {
		return this.split || this.window.matches;
	}

	/** In half of the page one view shows at a time, as on a phone. */
	setSplit(on: boolean): void {
		if (this.split === on) return;
		this.split = on;
		this.filled = 'song';
		this.options.shell.classList.toggle('split', on);
		this.update();
	}

	/** The view that fills a small page. */
	get part(): PageView {
		return this.filled;
	}

	pane(view: PageView): HTMLElement {
		return this.panes.get(view)!;
	}

	/** In sight, not behind another tab. */
	shows(view: PageView): boolean {
		if (this.small) return this.filled === view;
		return this.full ? this.full === view : this.groups.some(({ group }) => group.front === view);
	}

	open(view: PageView): void {
		if (this.small) this.filled = view;
		else if (view !== 'waves') {
			if (this.full && this.full !== view) this.full = undefined;
			this.dock = showView(this.dock, view);
		}
		this.update();
	}

	/** A button of the rail: shows the view, or puts it away when it is in sight. */
	toggle(view: DockView): void {
		if (this.small || !this.shows(view)) return this.open(view);
		this.close(this.dock.tree ? this.groupOf(view) : [view]);
	}

	/** The panel's button: its views away, or back at their places. */
	toggleAll(views: readonly DockView[]): void {
		if (views.some((view) => this.shows(view))) this.close(views);
		else {
			const front = this.dock.hidden.length ? views.find((view) => groupsOf(this.dock.tree).some((one) => one.front === view)) : undefined;
			this.dock = views.reduce(showView, this.dock);
			this.open(front ?? views[0] ?? 'song');
		}
	}

	close(views: readonly DockView[]): void {
		this.full = undefined;
		this.dock = views.reduce(hideView, this.dock);
		this.update();
	}

	/** The song is in sight: on a small page it takes the place of what is over it. */
	showSong(): void {
		if (this.small) this.open('song');
		else if (this.full && this.full !== 'song') this.fullOf(undefined);
	}

	/** One view over the whole window, or all of them again. */
	fullOf(view: DockView | undefined): void {
		this.full = view;
		this.update();
	}

	get isFull(): boolean {
		return this.full !== undefined;
	}

	/** The view lives in a tab of the songs now, or came back. */
	setAway(view: DockView, away: boolean): void {
		if (this.away.has(view) === away) return;
		if (away) this.away.add(view);
		else this.away.delete(view);
		this.update();
	}

	// ---- layouts by name

	get layoutNames(): { ready: string[]; own: string[] } {
		return { ready: Object.keys(LAYOUTS), own: Object.keys(this.layouts.own) };
	}

	use(name: string): void {
		const dock = this.layouts.own[name] ?? LAYOUTS[name];
		if (!dock) return;
		this.full = undefined;
		this.dock = dock;
		this.update();
	}

	save(name: string): void {
		this.layouts.own[name] = this.dock;
		this.keep();
	}

	forget(name: string): void {
		delete this.layouts.own[name];
		this.keep();
	}

	private keep(): void {
		this.layouts.now = this.dock;
		this.layouts.keep();
	}

	private groupOf(view: DockView): DockView[] {
		return this.groups.find(({ group }) => group.views.includes(view))?.group.views ?? [view];
	}

	// ---- drawing

	update(): void {
		if (!this.small) this.keep();
		this.draw();
		this.options.changed();
	}

	/** Draws the names and buttons of the heads again: a view's buttons follow what the host says. */
	drawHeads(): void {
		for (const head of this.heads) {
			if (!head.front || head.root.hidden) continue;
			this.options.fill(head.actions, head.front);
			head.fold();
		}
	}

	private draw(): void {
		const { shell, into } = this.options;
		shell.classList.toggle('small', this.small);
		const box = { x: 0, y: 0, w: into.clientWidth, h: into.clientHeight };
		const placed = this.placed(box);
		this.groups = placed.groups;
		const only = this.small ? this.filled : this.full;
		const shown: { group: Shown; box: Box }[] = only ? [{ group: { views: [only], front: only }, box }] : placed.groups;
		const fronts = new Set<PageView>(shown.map(({ group }) => group.front));
		for (const [view, pane] of this.panes) pane.hidden = !fronts.has(view);
		shown.forEach(({ group, box: at }, index) => this.drawGroup(this.headAt(index), group, at));
		for (const head of this.heads.slice(shown.length)) head.root.hidden = true;
		const lines = only ? [] : placed.lines;
		lines.forEach((line, index) => this.drawLine(this.lineAt(index), line));
		for (const line of this.lines.slice(lines.length)) line.hidden = true;
	}

	private drawGroup(head: Head, group: Shown, box: Box): void {
		const { front, views } = group;
		// The song has a strip of its tabs already. On a phone the bar below names the view, but the files have buttons.
		const bare = front === 'song' || (this.small && front !== 'files' && front !== 'browser');
		head.root.hidden = bare;
		head.front = front;
		const height = bare ? 0 : matchMedia('(pointer: coarse)').matches ? 40 : 32;
		position(head.root, { ...box, h: height });
		position(this.pane(front), { ...box, y: box.y + height, h: Math.max(0, box.h - height) });
		if (bare) return;
		head.root.dataset.view = front;
		redraw(head.names, views.map((view) => this.name(view, view === front)));
		this.options.fill(head.actions, front);
		redraw(head.tools, this.small ? [] : this.tools(front));
		head.fold();
	}

	private name(view: PageView, active: boolean): HTMLElement {
		const button = el('button', `panel-name${active ? ' active' : ''}`, VIEW_NAMES[view]);
		button.dataset.view = view;
		button.title = `${VIEW_NAMES[view]}. Drag it to another place, double-click for the full window`;
		return button;
	}

	/** Full window and back, and close. */
	tools(view: PageView): HTMLElement[] {
		const add = (icon: string, title: string, act: string) => {
			const button = el('button', 'action');
			button.innerHTML = iconHtml(icon);
			button.title = title;
			button.dataset.act = act;
			button.dataset.view = view;
			return button;
		};
		const full = this.full ? add('restore', 'Back to its place (Escape)', 'full') : add('maximize', 'Full window', 'full');
		return view === 'song' ? [full] : [full, add('close', `Close ${VIEW_NAMES[view]}`, 'close')];
	}

	/** A click on one of the tools, wherever they are drawn. */
	act(event: Event): void {
		const { act, view } = (event.target as Element).closest<HTMLElement>('[data-act]')?.dataset ?? {};
		if (act === 'full') this.fullOf(this.full ? undefined : (view as DockView));
		else if (act === 'close') this.close([view as DockView]);
	}

	private headAt(index: number): Head {
		const known = this.heads[index];
		if (known) return known;
		const root = el('div', 'panel-head');
		const names = el('div', 'panel-names');
		const actions = el('div', 'actions');
		const tools = el('div', 'actions');
		const { button, fold } = headFold(names, actions);
		root.append(names, actions, button, tools);
		const head: Head = { root, names, actions, tools, fold };
		root.addEventListener('click', (event) => {
			const view = nameUnder(event);
			if (view) this.open(view);
			else this.act(event);
		});
		root.addEventListener('dblclick', (event) => {
			if (nameUnder(event) && !this.small && head.front !== 'waves') this.fullOf(this.full ? undefined : head.front);
		});
		root.addEventListener('pointerdown', (event) => this.press(event));
		this.options.into.append(root);
		this.heads[index] = head;
		return head;
	}

	// ---- dragging

	private lineAt(index: number): HTMLElement {
		const known = this.lines[index];
		if (known) return known;
		const line = this.options.into.appendChild(el('div', 'dock-line'));
		line.setAttribute('role', 'separator');
		this.lines[index] = line;
		return line;
	}

	private drawLine(node: HTMLElement, line: Line): void {
		node.hidden = false;
		node.dataset.dir = line.dir;
		position(node, line.box);
		node.onpointerdown = (event) => this.dragLine(event, node, line);
	}

	private placed(box: Box): Placed {
		return place(this.dock.tree, new Set([...this.dock.hidden, ...this.away]), box, isTouch() ? BROWSER_LEAST : 0);
	}

	private dragLine(event: PointerEvent, node: HTMLElement, line: Line): void {
		event.preventDefault();
		const row = line.dir === 'row';
		const around = this.options.into.getBoundingClientRect();
		const lines = this.placed({ x: 0, y: 0, w: around.width, h: around.height }).lines.filter(({ path }) => path.join() === line.path.join());
		const at = lines.findIndex(({ index }) => index === line.index);
		const edge = (one: Line | undefined, fallback: number) => (one ? (row ? one.box.x : one.box.y) : fallback);
		const start = edge(lines[at - 1], row ? line.split.x : line.split.y);
		const end = edge(lines[at + 1], row ? line.split.x + line.split.w : line.split.y + line.split.h);
		track(event, node, {
			move: ({ clientX, clientY }) => {
				const point = row ? clientX - around.left : clientY - around.top;
				this.dock = moveLine(this.dock, line, (point - start) / (end - start));
				this.draw();
			},
			end: () => this.update(),
		});
	}

	/** A press on a view's name that moves becomes a drag of the view. */
	private press(event: PointerEvent): void {
		const view = nameUnder(event);
		if (!view || event.button !== 0 || this.small || this.full) return;
		const { clientX, clientY } = event;
		let to: { target: DockView; side: Side } | undefined;
		let moved = false;
		track(event, event.currentTarget as HTMLElement, {
			move: (now) => {
				moved ||= Math.hypot(now.clientX - clientX, now.clientY - clientY) > SLACK;
				if (moved) to = this.markAt(now, view);
			},
			end: (dropped) => {
				this.mark.hidden = true;
				if (!dropped || !to) return;
				this.dock = moveView(this.dock, view, to.target, to.side);
				this.update();
			},
		}, false);
	}

	/** Shows where the view would go, and says it. */
	private markAt({ clientX, clientY }: PointerEvent, view: DockView): { target: DockView; side: Side } | undefined {
		const around = this.options.into.getBoundingClientRect();
		const [x, y] = [clientX - around.left, clientY - around.top];
		const over = this.groups.find(({ box }) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h);
		this.mark.hidden = !over;
		if (!over) return undefined;
		const target = over.group.front;
		const side = sideAt(over.box, x, y, target === 'song');
		const alone = over.group.views.length === 1 && target === view;
		this.mark.hidden = alone || (side === 'tabs' && over.group.views.includes(view));
		position(this.mark, halfOf(over.box, side));
		return this.mark.hidden ? undefined : { target, side };
	}
}

const nameUnder = (event: Event): DockView | undefined => (event.target as Element).closest<HTMLElement>('.panel-name')?.dataset.view as DockView | undefined;

function position(node: HTMLElement, { x, y, w, h }: Box): void {
	node.style.left = `${x}px`;
	node.style.top = `${y}px`;
	node.style.width = `${w}px`;
	node.style.height = `${h}px`;
}

/** The nearest side, or the tabs in the middle and over the head. The song has no tabs of other views. */
function sideAt(box: Box, x: number, y: number, song: boolean): Side {
	const [across, down] = [(x - box.x) / box.w, (y - box.y) / box.h];
	const sides: [Side, number][] = [['left', across], ['right', 1 - across], ['top', down], ['bottom', 1 - down]];
	const [side, distance] = sides.reduce((best, one) => (one[1] < best[1] ? one : best));
	return !song && (distance > 0.28 || y - box.y < 32) ? 'tabs' : side;
}

function halfOf(box: Box, side: Side): Box {
	const { x, y, w, h } = box;
	if (side === 'tabs') return box;
	if (side === 'left' || side === 'right') return { x: side === 'left' ? x : x + w / 2, y, w: w / 2, h };
	return { x, y: side === 'top' ? y : y + h / 2, w, h: h / 2 };
}

/** Follows the pointer from a press to its release. Escape, or a lost pointer, ends without a drop. */
function track(event: PointerEvent, node: HTMLElement, { move, end }: { move(event: PointerEvent): void; end(dropped: boolean): void }, capture = true): void {
	if (capture) node.setPointerCapture(event.pointerId);
	const stop = new AbortController();
	const { signal } = stop;
	const finish = (dropped: boolean) => {
		stop.abort();
		end(dropped);
	};
	const mine = (run: (one: PointerEvent) => void) => (one: PointerEvent) => one.pointerId === event.pointerId && run(one);
	window.addEventListener('pointermove', mine(move), { signal });
	window.addEventListener('pointerup', mine(() => finish(true)), { signal });
	window.addEventListener('pointercancel', mine(() => finish(false)), { signal });
	window.addEventListener('keydown', (one) => one.key === 'Escape' && finish(false), { signal, capture: true });
}
