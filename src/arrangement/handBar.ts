// The row of buttons under the Session for a finger: what the picked clip, empty cell or scene can do, one tap away. After
// Copy or Cut the row says where the clip goes instead, until Done.
import { el } from '../ui/dom.ts';

export interface HandButton {
	label: string;
	title: string;
	run: (button: HTMLElement) => void;
}

export class HandBar {
	readonly root = el('div', 'hand-bar');

	constructor() {
		this.root.setAttribute('role', 'toolbar');
		this.root.setAttribute('aria-label', 'The picked clip or scene');
	}

	/** `name`: what is picked, or what the next tap does. */
	show(name: string, buttons: readonly HandButton[]): void {
		this.root.replaceChildren(
			el('span', 'hand-name', name),
			...buttons.map(({ label, title, run }) => {
				const button = el('button', 'hand-button', label);
				button.title = title;
				button.addEventListener('click', () => run(button));
				return button;
			}),
		);
	}
}
