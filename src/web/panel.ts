// The panel below the song: Devices, Faders, Visuals and the Output, one in front.
import type { ToShell } from '../host/web/protocol';
import { el } from '../ui/dom';
import type { Actions } from './actions';
import type { Host } from './host';
import { redraw } from './redraw';
import type { Views } from './views';

type Mount = Extract<ToShell, { type: 'mount' }>;
interface Page {
	id: string;
	name: string;
	/** The context key that is true while the view is in a tab of its own. */
	away?: string;
	root?: HTMLElement;
}

const KEY = 'strdltn.panel';

export class Panel {
	private readonly pages: Page[];
	private front = localStorage.getItem(KEY) ?? 'strdltn.devices';
	private readonly names = el('div', 'panel-names');
	private readonly buttons = el('div', 'actions');
	private readonly body = el('div', 'panel-body');
	private readonly output = el('pre', 'output');
	private shown = true;
	private readonly away = new Set<string>();

	constructor(
		private readonly host: Host,
		private readonly views: Views,
		private readonly actions: Actions,
		into: HTMLElement,
		visuals: HTMLElement,
		private readonly changed: (front: string, shown: boolean) => void,
	) {
		this.pages = [
			{ id: 'strdltn.devices', name: 'strdltn::Devices', away: 'strdltn.devicesFloating' },
			{ id: 'strdltn.mixer', name: 'strdltn::Faders', away: 'strdltn.mixerFloating' },
			{ id: 'strdltn.visuals', name: 'strdltn::Visuals', root: visuals },
			{ id: 'output', name: 'Output', root: this.output },
		];
		const head = el('div', 'panel-head');
		head.append(this.names, this.buttons);
		this.body.append(visuals, this.output);
		into.append(head, this.body);
		host.on('output', ({ lines }) => this.write(lines));
		host.on('context', ({ key, value }) => this.floated(key, !!value));
		actions.watch(() => actions.fill(this.buttons, this.front));
		this.draw();
	}

	/** The view in front. */
	get inFront(): string {
		return this.front;
	}

	place({ view }: Mount, root: HTMLElement): void {
		const page = this.pages.find((one) => one.id === view);
		if (page) page.root = root;
		this.body.append(root);
		this.show();
	}

	has(id: string): boolean {
		return this.pages.some((page) => page.id === id);
	}

	/** Called once the host runs, and each time the panel opens or closes. */
	setShown(shown: boolean): void {
		this.shown = shown;
		this.show();
	}

	open(id: string): void {
		this.front = id;
		localStorage.setItem(KEY, id);
		this.draw();
		this.show();
	}

	focus(): void {
		this.views.focus(this.pages.find((page) => page.id === this.front)?.root);
	}

	private write(lines: string): void {
		const atEnd = this.output.scrollTop + this.output.clientHeight >= this.output.scrollHeight - 20;
		this.output.append(lines);
		while (this.output.childNodes.length > 2000) this.output.firstChild?.remove();
		if (atEnd) this.output.scrollTop = this.output.scrollHeight;
	}

	private floated(key: string, away: boolean): void {
		const page = this.pages.find((one) => one.away === key);
		if (!page || this.away.has(page.id) === away) return;
		if (away) this.away.add(page.id);
		else this.away.delete(page.id);
		if (away && this.front === page.id) this.open(this.pages.find((one) => !this.away.has(one.id))!.id);
		else this.draw();
	}

	private draw(): void {
		redraw(
			this.names,
			this.pages
				.filter((page) => !this.away.has(page.id))
				.map((page) => {
					const button = el('button', `panel-name${page.id === this.front ? ' active' : ''}`, page.name);
					button.dataset.view = page.id;
					button.addEventListener('click', () => this.open(page.id));
					return button;
				}),
		);
		this.actions.fill(this.buttons, this.front);
	}

	private show(): void {
		for (const { id, root } of this.pages) {
			const shown = this.shown && id === this.front;
			if (root?.classList.contains('view')) this.views.setShown(root, shown);
			else if (root) root.hidden = !shown;
			if (id === 'strdltn.devices' || id === 'strdltn.mixer') this.host.post({ type: 'sight', view: id, visible: shown });
		}
		this.changed(this.front, this.shown);
	}
}
