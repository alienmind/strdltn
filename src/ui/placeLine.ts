// Where the user is, as a line: the way back and the steps down to here, each a button to it ("< Clips > kick / Four").
// The web page has one for everything it shows (src/web/placeBar.ts); in VS Code the window of a clip has it in its head.
import { ICONS } from '../browser/icons';
import { el } from './dom';
import './placeLine.css';

export interface PlaceStep {
	label: string;
	title?: string;
	/** Goes there. Without it the step is only a name. */
	run?: () => void;
	className?: string;
}

export function backButton(back: () => void, title = 'Back'): HTMLButtonElement {
	const button = el('button', 'place-back');
	button.type = 'button';
	button.innerHTML = ICONS.back ?? '';
	button.title = title;
	button.setAttribute('aria-label', title);
	button.addEventListener('click', back);
	return button;
}

/** The steps alone. The last one is where the user is. */
export function placeSteps(steps: readonly PlaceStep[]): HTMLElement {
	const line = el('nav', 'place-steps');
	line.setAttribute('aria-label', 'Where you are');
	steps.forEach(({ label, title, run, className = '' }, index) => {
		const here = index === steps.length - 1;
		const step = line.appendChild(el(run ? 'button' : 'span', `place-step${here ? ' here' : ''} ${className}`.trimEnd(), label));
		if (title) step.title = title;
		if (here) step.setAttribute('aria-current', 'location');
		if (run) step.addEventListener('click', run);
	});
	return line;
}
