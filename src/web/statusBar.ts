// The line at the bottom: what the extension writes there, and what it says for a moment.
import type { ToShell } from '../host/web/protocol';
import { el } from '../ui/dom';
import type { Host } from './host';
import { withIcons } from './icons';

type Status = Extract<ToShell, { type: 'status' }>;

export class StatusBar {
	private readonly items = new Map<string, HTMLButtonElement>();
	private readonly left = el('div', 'status-items');
	private readonly said = el('div', 'said');
	private readonly right = el('div', 'status-items');
	private readonly owned: { item: HTMLElement; text: string; run: () => void }[] = [];
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly host: Host,
		into: HTMLElement,
	) {
		into.append(this.left, this.said, this.right);
		host.on('status', (status) => this.show(status));
		host.on('say', ({ text, ms }) => this.say(text, ms));
	}

	say(text: string, ms = 5000): void {
		withIcons(this.said, text);
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.said.replaceChildren(), ms);
	}

	/** The page's own signs that show now, for a page without this line. */
	get signs(): { text: string; run: () => void }[] {
		return this.owned.filter(({ item }) => item.isConnected && !item.hidden);
	}

	/** A sign of the page's own, at the right. */
	own(text: string, tooltip: string, run: () => void): HTMLButtonElement {
		const item = this.right.appendChild(el('button', 'status-item'));
		withIcons(item, text);
		item.title = tooltip;
		item.addEventListener('click', run);
		this.owned.push({ item, text, run });
		return item;
	}

	private show({ id, text, tooltip, command, error, visible }: Status): void {
		const item = this.items.get(id) ?? this.left.appendChild(el('button', 'status-item'));
		this.items.set(id, item);
		item.hidden = !visible || !text;
		withIcons(item, text);
		item.title = tooltip;
		item.classList.toggle('error', error);
		item.disabled = !command;
		item.onclick = () => command && this.host.run(command);
	}
}
