// Pieces the picture cards of the Rack share: a picture put left of a card's knobs, as the devices of Live show their
// display beside their knobs, a card with the values a hand or a knob moved since it was drawn, and both together.
import type { RackCard } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import { plotBox, type PlotBox } from '../../ui/plot.ts';
import type { RackContext } from './types.ts';

/** Puts `picture` left of the knobs of `node` (a card drawn the generic way), in one row of the card's height. */
export function besideKnobs(node: HTMLElement, picture: HTMLElement): void {
	const body = el('div', 'plot-row');
	body.appendChild(picture);
	const knobs = node.querySelector(':scope > .card-knobs');
	if (knobs) {
		knobs.before(body);
		if (knobs.children.length) body.appendChild(knobs);
		else knobs.remove();
	} else node.appendChild(body);
}

/** `card` with the values of `moved` (by param name) in its params: a moved param that the code did not write counts as written. */
export function withValues(card: RackCard, moved: ReadonlyMap<string, number>): RackCard {
	if (!moved.size) return card;
	return {
		...card,
		params: card.params.map((p) => {
			const value = moved.get(p.name);
			if (value === undefined) return p;
			return { ...p, value, kind: p.kind === 'missing' ? 'literal' : p.kind };
		}),
	};
}

/**
 * A card drawn the generic way with a plot left of its knobs: `draw` paints the plot from the card as it is shown, with
 * the values of a knob in the hand, so the picture follows the knob before the code is written.
 */
export function pictureCard(card: RackCard, ctx: RackContext, className: string, title: string, draw: (canvas: HTMLCanvasElement, shown: RackCard) => void): { node: HTMLElement; plot: PlotBox } {
	const node = ctx.card(card);
	node.classList.add(`${className}-device`);
	const moved = new Map<string, number>();
	const plot = plotBox(`picture-box ${className}-box`, title, (canvas) => draw(canvas, withValues(card, moved)));
	besideKnobs(node, plot.root);
	ctx.onMove((changed, param, value) => {
		if (changed.id !== card.id) return;
		moved.set(param.name, value);
		plot.redraw();
	});
	ctx.onDispose(() => plot.dispose());
	return { node, plot };
}
