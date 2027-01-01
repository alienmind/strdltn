// A dialog of the page: a title, what is in it, and its way out (the cross, Escape, a click beside it, Back on a phone).
import { el } from '../ui/dom';
import { layerOpened } from '../ui/layer';
import { iconHtml } from './icons';

export interface Dialog {
	node: HTMLDialogElement;
	body: HTMLElement;
	close(): void;
}

/** `left` runs once, however the dialog closes. */
export function openDialog(title: string, className: string, left: () => void = () => undefined): Dialog {
	const node = el('dialog', `box ${className}`);
	const head = el('div', 'box-head');
	const cross = el('button', 'action');
	cross.innerHTML = iconHtml('close');
	cross.title = 'Close';
	head.append(el('h2', undefined, title), cross);
	const body = el('div', 'box-body');
	node.append(head, body);
	const close = () => node.close();
	const gone = layerOpened(close);
	cross.addEventListener('click', close);
	node.addEventListener('pointerdown', (event) => event.target === node && close());
	node.addEventListener('close', () => {
		gone();
		node.remove();
		left();
	});
	document.body.append(node);
	node.showModal();
	return { node, body, close };
}
