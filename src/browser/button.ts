// The icon button of the Browser view: an icon, a tooltip, and a click that does not reach the row under it.
import { el } from '../ui/dom.ts';
import { icon } from './icons.ts';

export const button = (name: string, title: string, onClick: (event: MouseEvent) => void, className = 'icon-button'): HTMLButtonElement => {
	const b = el('button', className);
	b.innerHTML = icon(name);
	b.title = title;
	b.addEventListener('click', (event) => {
		event.stopPropagation();
		onClick(event);
	});
	return b;
};
