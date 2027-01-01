// A dialog of the page: a title, what is in it, and its way out (the cross, Escape, a click beside it, Back on a phone).
import { closeButton } from '../ui/closeButton';
import { el } from '../ui/dom';
import { layerOpened } from '../ui/layer';

export interface Dialog {
	node: HTMLDialogElement;
	body: HTMLElement;
	close(): void;
}

/** `left` runs once, however the dialog closes. */
export function openDialog(title: string, className: string, left: () => void = () => undefined): Dialog {
	const node = el('dialog', `box ${className}`);
	const head = el('div', 'box-head');
	const body = el('div', 'box-body');
	node.append(head, body);
	const close = () => node.close();
	head.append(el('h2', undefined, title), closeButton(close));
	const gone = layerOpened(close);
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
