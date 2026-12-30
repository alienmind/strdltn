// The value of the knob in the hand, above the finger that covers it. One for the page: one knob is turned at a time.
import { el } from './dom.ts';

let bubble: HTMLElement | undefined;

/** Shows `text` over `anchor`, the knob. */
export function showBubble(anchor: HTMLElement, name: string, text: string): void {
	bubble ??= el('div', 'knob-bubble');
	bubble.replaceChildren(el('span', undefined, name), el('strong', undefined, text));
	if (!bubble.isConnected) document.body.appendChild(bubble);
	const box = anchor.getBoundingClientRect();
	const { offsetWidth: width, offsetHeight: height } = bubble;
	bubble.style.left = `${Math.max(4, Math.min(innerWidth - width - 4, box.left + box.width / 2 - width / 2))}px`;
	// Under the knob when there is no room above it: at the side the hand would cover it.
	bubble.style.top = `${box.top - height - 14 >= 4 ? box.top - height - 14 : box.bottom + 14}px`;
}

export function hideBubble(): void {
	bubble?.remove();
}
