// The Rack of the functions a song declares: a card each, with its arguments and the parts that call it. A function no
// part calls is dim: it is there, and makes no sound. See "Shared devices" in doc/ARCHITECTURE.md.
import type { FromDevices, SharedView } from '../shared/devices.ts';
import { el } from '../ui/dom.ts';
import { closeMenu, showMenuUnder } from '../ui/menu.ts';

type SharedFunction = SharedView['functions'][number];

export class SharedPanel {
	readonly root = el('section', 'panel rack shared');
	private readonly row: HTMLElement;
	private view?: SharedView;
	private drawn = '';

	constructor(private readonly post: (message: FromDevices) => void) {
		const head = this.root.appendChild(el('header'));
		head.appendChild(el('span', 'rack-tag', 'RACK'));
		head.appendChild(el('span', 'rack-sep', '|'));
		head.appendChild(el('span', 'name', 'Shared'));
		head.appendChild(el('span', 'gap'));
		const add = head.appendChild(el('button', 'head-btn rack-add', '+'));
		add.title = 'Write a ready-made function into the song. It makes no sound until a part calls it';
		add.addEventListener('click', () => this.openAdd(add));
		const section = this.root.appendChild(el('div', 'rack-main')).appendChild(el('div', 'rack-body')).appendChild(el('div', 'rack-section'));
		section.appendChild(el('div', 'rack-label', 'Functions of this song'));
		this.row = section.appendChild(el('div', 'rack-row'));
	}

	/** The same functions again (each edit of the song sends them): the cards stay. */
	set(view: SharedView | undefined): void {
		const next = JSON.stringify(view);
		if (next === this.drawn) return;
		this.drawn = next;
		this.view = view;
		closeMenu();
		const cards = (view?.functions ?? []).map((one) => this.card(one));
		this.row.replaceChildren(...(cards.length ? cards : [el('div', 'card-note', 'No function yet. Add a ready-made one with +, then add it to a part.')]));
	}

	private card({ name, args, users, inside, open }: SharedFunction): HTMLElement {
		const card = el('div', `rack-card shared-card${users.length ? '' : ' unused'}`);
		card.dataset.function = name;
		const head = card.appendChild(el('div', 'card-head'));
		const title = head.appendChild(el('button', 'title', `${name}()`));
		title.title = 'Show it in the code';
		title.addEventListener('click', () => this.post({ type: 'sharedShow', name }));
		head.appendChild(el('span', 'gap'));
		const remove = head.appendChild(el('button', 'head-btn shared-remove', '×'));
		remove.title = users.length ? `${users.join(', ')} ${users.length > 1 ? 'use' : 'uses'} it` : 'Take it out of the song';
		remove.addEventListener('click', () => this.post({ type: 'sharedRemove', name }));
		const list = card.appendChild(el('div', 'shared-args'));
		for (const arg of args) list.appendChild(el('div', 'shared-arg', arg.about ? `${arg.name}: ${arg.about}` : arg.name));
		card.appendChild(el('div', 'shared-users', users.length ? `In ${users.join(', ')}` : 'In no part yet'));
		const row = card.appendChild(el('div', 'shared-row'));
		if (inside) {
			const devices = row.appendChild(el('button', `head-btn shared-inside${open ? ' on' : ''}`, 'Devices'));
			devices.title = open ? 'Close the devices inside it' : 'Show the devices inside it: an edit there changes every part that has it';
			devices.setAttribute('aria-pressed', String(open));
			devices.addEventListener('click', () => this.post({ type: 'rackBody', name, on: !open }));
		}
		const use = row.appendChild(el('button', 'head-btn shared-use', 'Add to...'));
		use.title = 'Write its call at the end of a part';
		use.addEventListener('click', () => this.post({ type: 'sharedUse', name }));
		return card;
	}

	private openAdd(anchor: HTMLElement): void {
		const ready = this.view?.ready ?? [];
		const entries = ready.map(({ name, title }) => ({ label: title, run: () => this.post({ type: 'sharedAdd', name }) }));
		showMenuUnder(anchor.getBoundingClientRect(), [{ heading: 'Ready-made functions' }, ...(entries.length ? entries : [{ label: 'The song has them all', run: () => {}, disabled: true }])], 'end');
	}
}
