// The bar of keys at the left of a large page. It is out of sight, so the song has the whole width, and a key with our
// logo at the edge brings it over the views: under the mouse, by a click or a tap. It goes when the hand leaves it or a
// key was pressed. Kept open (the layout list says so), it has a column of its own.
import { el } from '../ui/dom';
import { NEON_ICONS } from './neonIcons';

const KEPT = 'strdltn.rail';
/** A hand that slips off the bar for a moment does not lose it. */
const LEAVE_MS = 350;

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

	private show(on: boolean): void {
		clearTimeout(this.leaving);
		this.shell.classList.toggle('rail-open', on && !this.kept);
		this.handle.setAttribute('aria-expanded', String(on));
	}

	private listen(): void {
		const { root, handle } = this;
		const mouse = (event: PointerEvent) => event.pointerType === 'mouse';
		handle.addEventListener('click', () => {
			this.show(true);
			this.keys.get('browser')?.focus({ preventScroll: true });
		});
		handle.addEventListener('pointerenter', (event) => mouse(event) && this.show(true));
		root.addEventListener('pointerenter', () => clearTimeout(this.leaving));
		// The key too: a hand can go away from it before it was ever over the bar.
		for (const node of [root, handle]) {
			node.addEventListener('pointerleave', (event) => {
				if (!mouse(event)) return;
				clearTimeout(this.leaving);
				this.leaving = setTimeout(() => this.show(false), LEAVE_MS);
			});
		}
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
