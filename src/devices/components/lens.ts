// The card of every pattern function without a component of its own: what the call did to the notes, drawn from the
// notes the song's engine plays before and after it, by the face of the function's family (shared/rack/faces.ts).
import { hintOf } from '../../shared/rack/faces.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { drawLens, drawNote } from '../../ui/lensPlots.ts';
import { pictureCard } from './picture.ts';
import type { LensView, RackComponent, RackContext } from './types.ts';

function wordsFor({ data, waiting }: LensView): string | undefined {
	if (data?.error) return 'no picture here';
	if (data?.after.length || data?.before.length) return undefined;
	return waiting ? 'play to see it' : 'silent';
}

function lensCard(card: RackCard, ctx: RackContext): HTMLElement {
	const face = card.face ?? 'lanes';
	let view: LensView = { waiting: true };
	const { node, plot } = pictureCard(card, ctx, 'lens', hintOf(face), (canvas) => {
		const words = wordsFor(view);
		if (words !== undefined || !view.data) drawNote(canvas, words ?? '');
		else drawLens(canvas, face, view.data);
	});
	node.classList.add(`face-${face}`);
	ctx.onLens(card.id, (next) => {
		view = next;
		plot.root.classList.toggle('waiting', next.waiting);
		plot.canvas.title = next.data?.error ? `The part could not be asked apart from its song: ${next.data.error}` : hintOf(face);
		plot.redraw();
	});
	return node;
}

export const lens: RackComponent = {
	method: 'lens',
	claims: [],
	draw: (card, ctx) => [lensCard(card, ctx)],
};
