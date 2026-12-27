// The frame of a card of what a part plays (Notes, Sequence, Drum Rack): the LED that turns the part's own notes off and
// on, the title, and Expand, which opens the part's piano roll or step sequencer over the view. And the line beside a
// card's title that lists the calls a card of several stands for.
import { el } from '../../ui/dom.ts';
import type { RackContext } from './types.ts';

export function generatorCard(title: string, className: string, ctx: RackContext, generator?: { editable: boolean; off?: boolean }): { node: HTMLElement; head: HTMLElement } {
	const off = !!generator?.off;
	const node = el('div', `rack-card generator ${className}${off ? ' bypassed' : ''}`);
	const head = node.appendChild(el('div', 'card-head'));
	if (generator?.editable) {
		const power = head.appendChild(el('button', `power${off ? '' : ' on'}`));
		power.title = off
			? 'Off: the part plays none of its own notes, they wait in a comment ("~"/*off "..."*/). Click to play them again'
			: "On. Click to turn the part's own notes off: they wait in a comment, the sound stays for a keyboard";
		power.addEventListener('click', () => ctx.post({ type: 'rackGenerator' }));
	}
	head.appendChild(el('span', 'title', title));
	return { node, head };
}

export function expandButton(head: HTMLElement, ctx: RackContext, what: string): void {
	head.appendChild(el('span', 'gap'));
	const button = head.appendChild(el('button', 'tool card-expand', 'Expand'));
	button.title = `Open the ${what} over the view`;
	button.addEventListener('click', () => ctx.post({ type: 'rackExpand' }));
}

/** The line beside the title: the calls a card stands for and the text they are given (`headLine`). Nothing for none. */
export function callsLine(node: HTMLElement, text: string): void {
	node.querySelector(':scope > .card-head > .card-calls')?.remove();
	if (!text) return;
	const line = el('div', 'card-calls', text);
	line.title = text;
	node.querySelector(':scope > .card-head > .title')?.after(line);
}
