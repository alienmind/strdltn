// The card of every pattern function without a component of its own: what the call did to the notes, drawn from the
// notes the song's engine plays before and after it, by the face of the function's family (shared/rack/faces.ts). While
// the song plays, the picture shows the cycles it is in, with a line at its place.
import { type Face, hintOf } from '../../shared/rack/faces.ts';
import { type LensData, windowAt } from '../../shared/rack/lens.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import { cyclesOf, litAt, type PlayLine, playLine } from '../../ui/lensFrame.ts';
import { drawLens, drawNote } from '../../ui/lensPlots.ts';
import { pictureCard } from './picture.ts';
import type { LensView, RackComponent, RackContext } from './types.ts';

function wordsFor({ data, waiting }: LensView): string | undefined {
	if (data?.error) return 'no picture here';
	if (data?.after.length || data?.before.length) return undefined;
	return waiting ? 'play to see it' : 'silent';
}

/** The cycles a face shows for the moment `cycle` of the song, and how far the song is into them. */
function shownAt(face: Face, data: LensData, cycle: number | undefined): { data: LensData; at?: number } {
	const into = cycle === undefined ? undefined : cycle - (data.base ?? 0);
	const shown = windowAt(data, cyclesOf(face, data), into);
	const at = cycle === undefined ? undefined : cycle - (shown.base ?? 0);
	return { data: shown, ...(at !== undefined && at >= 0 && at < shown.cycles ? { at } : {}) };
}

/** The line of the song over a picture: an element of its own, so the picture is not drawn again for it. */
function songLine(): { node: HTMLElement; put(line: PlayLine | undefined): void } {
	const node = el('div', 'song-line');
	node.hidden = true;
	return {
		node,
		put(line) {
			node.hidden = !line;
			if (!line) return;
			node.style.height = `${line.length}px`;
			node.style.transform = `translate(${line.x}px, ${line.y}px)${line.turn === undefined ? '' : ` rotate(${line.turn}turn)`}`;
		},
	};
}

function lensCard(card: RackCard, ctx: RackContext): HTMLElement {
	const face = card.face ?? 'lanes';
	let view: LensView = { waiting: true };
	let cycle: number | undefined;
	let drawn = '';
	const line = songLine();
	const { node, plot } = pictureCard(card, ctx, 'lens', hintOf(face), (canvas) => {
		const words = wordsFor(view);
		if (words !== undefined || !view.data) return drawNote(canvas, words ?? '');
		const shown = shownAt(face, view.data, cycle);
		drawLens(canvas, face, shown.data, shown.at);
	});
	plot.root.appendChild(line.node);
	node.classList.add(`face-${face}`);
	ctx.onLens(card.id, (next) => {
		view = next;
		plot.root.classList.toggle('waiting', next.waiting);
		plot.canvas.title = next.data?.error ? `The part could not be asked apart from its song: ${next.data.error}` : hintOf(face);
		plot.redraw();
	});
	ctx.onMotion(plot.root, (now) => {
		if (!view.data || wordsFor(view) !== undefined) return line.put(undefined);
		cycle = now;
		const shown = shownAt(face, view.data, now);
		const key = `${shown.data.base} ${litAt(face, shown.data, shown.at)}`;
		if (key !== drawn) plot.redraw();
		drawn = key;
		line.put(shown.at === undefined ? undefined : playLine(face, shown.data, shown.at, plot.canvas.clientWidth, plot.canvas.clientHeight));
	});
	return node;
}

export const lens: RackComponent = {
	method: 'lens',
	claims: [],
	draw: (card, ctx) => [lensCard(card, ctx)],
};
