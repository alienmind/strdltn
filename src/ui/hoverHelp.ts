// A help card that shows after the pointer rests on an element, as VS Code's hover does, and goes when it leaves. One
// card at a time on the page. Its look is the function card's (functionCard.css).
import { el } from './dom.ts';
import './functionCard.css';

/** How long the pointer rests before the card shows. */
const DELAY = 600;

/** The card showing now: one for the whole page. */
const current: { card?: HTMLElement } = {};

function hide(): void {
	current.card?.remove();
	current.card = undefined;
}

/** The card `build` makes shows under (or above) `target` after the pointer rests on it. */
export function hoverHelp(target: HTMLElement, build: () => HTMLElement | undefined): void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	target.addEventListener('pointerenter', () => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			const card = build();
			if (!card || !target.isConnected) return;
			hide();
			card.classList.add('fn-help', 'hover-help');
			document.body.appendChild(card);
			const box = target.getBoundingClientRect();
			const below = box.bottom + 4 + card.offsetHeight <= window.innerHeight;
			card.style.left = `${Math.max(4, Math.min(box.left, window.innerWidth - card.offsetWidth - 4))}px`;
			card.style.top = `${below ? box.bottom + 4 : Math.max(4, box.top - card.offsetHeight - 4)}px`;
			current.card = card;
			// A redraw takes the target away without a pointerleave: the card goes with it.
			const watch = setInterval(() => {
				if (target.isConnected && current.card === card) return;
				clearInterval(watch);
				if (current.card === card) hide();
			}, 300);
		}, DELAY);
	});
	target.addEventListener('pointerleave', () => {
		clearTimeout(timer);
		hide();
	});
	target.addEventListener('pointerdown', () => {
		clearTimeout(timer);
		hide();
	});
}

/** An empty card to fill: the root of a help card. */
export function helpRoot(): HTMLElement {
	return el('div', 'fn-help');
}
