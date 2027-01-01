// The cross that closes a window or a dialog: one drawing and one size everywhere.
import { ICONS } from '../browser/icons';
import { el } from './dom';

export function closeButton(close: () => void, title = 'Close'): HTMLButtonElement {
	const button = el('button', 'action close');
	button.type = 'button';
	button.innerHTML = ICONS.close ?? '';
	button.title = title;
	button.setAttribute('aria-label', title);
	button.addEventListener('click', close);
	return button;
}
