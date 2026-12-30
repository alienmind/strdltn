// The fold arrow of a strip or a group: down when open, right when folded, drawn by panel.css from `aria-expanded`, so a
// screen reader says the state too.
import { el } from './dom.ts';

export function foldButton(open: boolean, className = '', text = ''): HTMLButtonElement {
	const button = el('button', `fold${className ? ` ${className}` : ''}`, text);
	button.setAttribute('aria-expanded', String(open));
	return button;
}
