// What the page asks or shows by itself: a title, what is in it, and its way out. On a phone each is a page: it takes the
// place of the view, the bars stay, and the place line says where it is. On a large page so are those with a lot to read
// (`page`); a question stays a small box over the view, closed by its cross, Escape or a click beside it.
import { closeButton } from '../ui/closeButton';
import { el } from '../ui/dom';
import { layerOpened } from '../ui/layer';
import { backButton } from '../ui/placeLine';

export interface Dialog {
	node: HTMLDialogElement;
	body: HTMLElement;
	close(): void;
}

const shell = () => document.querySelector<HTMLElement>('.shell');
const pages = () => [...document.querySelectorAll<HTMLDialogElement>('dialog.page')];

/** The browser sends `close` a moment later. What follows a close (the next page, a view that takes keys again) is not to wait. */
function shut(node: HTMLDialogElement): void {
	node.close();
	node.dispatchEvent(new Event('close'));
}

/** `left` runs once, however the dialog closes. */
export function openDialog(title: string, className: string, left: () => void = () => undefined, page = false): Dialog {
	const node = el('dialog', `box ${className}`);
	const head = el('div', 'box-head');
	const body = el('div', 'box-body');
	node.append(head, body);
	const close = () => shut(node);
	const into = shell();
	const fills = !!into && (page || into.classList.contains('small'));
	const name = el('h2', undefined, title);
	head.append(...(fills ? [backButton(close, 'Back (Escape)'), name] : [name, closeButton(close)]));
	const gone = layerOpened(close, { title: () => title });
	const shown = fills ? showPage(node, into) : showBox(node, close);
	node.addEventListener('close', () => {
		gone();
		node.remove();
		shown();
		left();
	}, { once: true });
	return { node, body, close };
}

/** The function it gives back runs once the box is gone. */
function showBox(node: HTMLDialogElement, close: () => void): () => void {
	node.addEventListener('pointerdown', (event) => event.target === node && close());
	document.body.append(node);
	node.showModal();
	return () => undefined;
}

/** In the place of the views, which take no key meanwhile. The bars around them work on. */
function showPage(node: HTMLDialogElement, into: HTMLElement): () => void {
	const before = document.activeElement;
	const views = into.querySelector<HTMLElement>('.dock');
	node.classList.add('page');
	node.tabIndex = -1;
	into.append(node);
	node.show();
	views?.toggleAttribute('inert', true);
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || pages().at(-1) !== node || document.querySelector('dialog:modal, .menu')) return;
		event.preventDefault();
		event.stopPropagation();
		shut(node);
	};
	window.addEventListener('keydown', onKey, true);
	return () => {
		window.removeEventListener('keydown', onKey, true);
		if (pages().length) return;
		views?.toggleAttribute('inert', false);
		if (document.activeElement === document.body && before instanceof HTMLElement) before.focus();
	};
}

/** The user goes somewhere else: what is open in the place of the views goes, the last one first. */
export function closePages(): void {
	for (const page of pages().reverse()) shut(page);
}
