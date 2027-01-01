// The buttons of a panel's head when they leave no room for the names of the views in it: one button that lists them by
// name. A finger needs large buttons, and six of them covered the names in the side panel of a tablet.
import { el } from '../ui/dom';
import { showMenuUnder } from '../ui/menu';
import { iconHtml } from './icons';

/** Folds `actions` away when the names beside them are cut. Called after either of them changed. */
export type HeadFold = () => void;

export function headFold(names: HTMLElement, actions: HTMLElement): { button: HTMLElement; fold: HeadFold } {
	const button = el('button', 'action');
	button.innerHTML = iconHtml('more');
	button.title = 'More';
	button.hidden = true;
	const entries = () => [...actions.querySelectorAll('button')].map((one) => ({ label: one.title || (one.textContent ?? ''), disabled: one.disabled, run: () => one.click() }));
	button.addEventListener('click', () => showMenuUnder(button.getBoundingClientRect(), entries(), 'end'));
	const show = (folded: boolean) => {
		actions.hidden = folded;
		button.hidden = !folded;
	};
	const fold = () => {
		show(false);
		// One button takes as much room as the one in its place.
		if (actions.querySelectorAll('button').length > 1 && names.scrollWidth > names.clientWidth) show(true);
	};
	return { button, fold };
}
