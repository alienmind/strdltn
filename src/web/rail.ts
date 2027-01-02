// The bar of keys at the left of a large page. It is out of sight, so the song has the whole width. The mouse at the left
// edge of the page brings it over the views, and so does the key with our logo at the top left, by a click or a tap too. It
// goes when the hand leaves it or a key was pressed. Kept open (the layout list says so), it has a column of its own.
import { el } from '../ui/dom';
import { NEON_ICONS } from './neonIcons';

const KEPT = 'strdltn.rail';
/** A hand that slips off the bar for a moment does not lose it. */
const LEAVE_MS = 350;
/** The mouse is at the edge this near to it: a fast one skips pixels. */
const EDGE_PX = 4;

export type RailKey = keyof typeof NEON_ICONS;

export class Rail {
	private readonly keys = new Map<RailKey, HTMLButtonElement>();
	private readonly handle: HTMLButtonElement;
	private leaving?: ReturnType<typeof setTimeout>;

	constructor(private readonly root: HTMLElement, private readonly shell: HTMLElement) {
		this.handle = el('button', 'rail-handle neon-key');
		this.handle.innerHTML = NEON_ICONS.browser;
		this.handle.title = 'Browser, Files, Layout, Share, Manual and Settings';
		this.handle.setAttribute('aria-label', this.handle.title);
		root.before(this.handle);
		shell.classList.toggle('rail-kept', this.kept);
		this.show(false);
		this.listen();
	}

	add(name: RailKey, title: string, run: () => void): void {
		const button = this.root.appendChild(el('button', 'rail-button neon-key'));
		button.innerHTML = NEON_ICONS[name];
		button.dataset.opens = name;
		button.title = title;
		button.setAttribute('aria-label', title);
		button.addEventListener('click', () => {
			// Before the bar goes: a menu opens under its key.
			run();
			this.show(false);
		});
		this.keys.set(name, button);
	}

	space(): void {
		this.root.append(el('div', 'rail-space'));
	}

	place(name: RailKey): DOMRect | undefined {
		return this.keys.get(name)?.getBoundingClientRect();
	}

	light(name: RailKey, on: boolean): void {
		this.keys.get(name)?.classList.toggle('active', on);
	}

	get kept(): boolean {
		return localStorage.getItem(KEPT) === 'kept';
	}

	keep(on: boolean): void {
		if (on) localStorage.setItem(KEPT, 'kept');
		else localStorage.removeItem(KEPT);
		this.shell.classList.toggle('rail-kept', on);
		this.show(false);
	}

	private get open(): boolean {
		return this.shell.classList.contains('rail-open');
	}

	private show(on: boolean): void {
		this.stay();
		this.shell.classList.toggle('rail-open', on && !this.kept);
		this.handle.setAttribute('aria-expanded', String(on));
	}

	private stay(): void {
		clearTimeout(this.leaving);
		this.leaving = undefined;
	}

	private leave(): void {
		if (this.open) this.leaving ??= setTimeout(() => this.show(false), LEAVE_MS);
	}

	/** With a button down the mouse drags something, which may pass the edge. */
	private moved(event: PointerEvent): void {
		if (event.pointerType !== 'mouse' || this.shell.classList.contains('small')) return;
		const over = event.target instanceof Node && (this.root.contains(event.target) || this.handle.contains(event.target));
		const atEdge = event.clientX < EDGE_PX && event.clientY >= this.root.getBoundingClientRect().top;
		if (over || atEdge) this.stay();
		else this.leave();
		if (atEdge && !event.buttons && !this.open) this.show(true);
	}

	private listen(): void {
		const { root, handle } = this;
		handle.addEventListener('click', () => {
			this.show(true);
			this.keys.get('browser')?.focus({ preventScroll: true });
		});
		handle.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && this.show(true));
		document.addEventListener('pointermove', (event) => this.moved(event), { capture: true, passive: true });
		document.documentElement.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && this.leave());
		root.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') return;
			event.stopPropagation();
			this.show(false);
			handle.focus();
		});
		root.addEventListener('focusout', (event) => {
			if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) this.show(false);
		});
		document.addEventListener('pointerdown', (event) => {
			if (event.target instanceof Node && !root.contains(event.target) && !handle.contains(event.target)) this.show(false);
		}, true);
	}
}
