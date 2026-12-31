// A name typed where it stands: a small text field over the label of a clip. Enter or a click elsewhere takes the name,
// Escape leaves the old one.
import { el } from './dom.ts';
import './nameBox.css';

export interface NameBoxPlace {
	left: number;
	top: number;
	width: number;
}

/** Opens the field in `parent` (a positioned element). `done` gets the text, and says whether it is a name that can be used; `closed` runs when the field is gone. */
export function nameBox(parent: HTMLElement, place: NameBoxPlace, value: string, done: (text: string) => boolean, { says = 'Name of the clip', closed }: { says?: string; closed?: () => void } = {}): void {
	const back = document.activeElement;
	const input = parent.appendChild(el('input', 'name-box'));
	input.type = 'text';
	input.value = value;
	input.spellcheck = false;
	input.setAttribute('aria-label', says);
	input.style.left = `${Math.max(0, place.left)}px`;
	input.style.top = `${place.top}px`;
	input.style.width = `${Math.max(90, place.width)}px`;
	let open = true;
	const close = () => {
		open = false;
		input.remove();
		if (back instanceof HTMLElement && back.isConnected) back.focus();
		closed?.();
	};
	const take = () => {
		const text = input.value.trim();
		if (!text || text === value || done(text)) close();
		else input.select();
	};
	for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick'] as const) input.addEventListener(type, (event) => event.stopPropagation());
	input.addEventListener('keydown', (event) => {
		event.stopPropagation();
		if (event.key === 'Enter') take();
		else if (event.key === 'Escape') close();
		else return;
		event.preventDefault();
	});
	input.addEventListener('blur', () => {
		if (!open) return;
		if (input.value.trim() && input.value.trim() !== value) done(input.value.trim());
		close();
	});
	input.focus();
	input.select();
}
