// The order of the devices of a part. Only what works on the pattern has one that is heard, so only those cards are dragged
// (`movable`): pattern effects among themselves, and the functions the song declares among themselves. The sound effects
// run in the order of the engine, whatever the code says.
import type { FromDevices, RackView } from '../shared/devices.ts';
import { PlaceDrag } from '../ui/placeDrag.ts';

/** What a hand does something else with than move the card. */
const CONTROLS = 'button, input, select, textarea, svg, canvas, .knob-cell, .rack-knob';

export interface OrderedCards {
	view(): RackView | undefined;
	/** A card is in the hand: new cards wait until it is let go. */
	hold(): void;
	post(message: FromDevices): void;
}

export function dragCards(root: HTMLElement, { view, hold, post }: OrderedCards): void {
	const mark = (name: string, id: string | undefined) => {
		for (const card of root.querySelectorAll<HTMLElement>('.rack-card.movable')) card.classList.toggle(name, card.dataset.card === id);
	};
	/** The cards that change places with this one. */
	const group = (id: string): string[] => {
		const cards = view()?.cards ?? [];
		const section = cards.find((card) => card.id === id)?.section;
		return cards.filter((card) => card.movable && card.section === section).map((card) => card.id);
	};
	new PlaceDrag<string>(root, {
		placeOf: (target) => (target instanceof Element ? target.closest<HTMLElement>('.rack-card.movable')?.dataset.card : undefined),
		same: (one, other) => one === other,
		canDrag: (id, target) => target instanceof Element && !target.closest(CONTROLS) && group(id).length > 1,
		markDrop: (to, from) => {
			if (to !== undefined) hold();
			const order = group(from);
			const at = to === undefined ? -1 : order.indexOf(to);
			mark('drop-left', at >= 0 && at < order.indexOf(from) ? to : undefined);
			mark('drop-right', at > order.indexOf(from) ? to : undefined);
		},
		markLifted: (id) => mark('lifted', id),
		drop: (from, to) => {
			const order = group(from);
			const at = order.indexOf(to);
			if (at < 0) return;
			order.splice(order.indexOf(from), 1);
			order.splice(at, 0, from);
			post({ type: 'rackOrder', order });
		},
	});
}
