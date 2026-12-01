// The arpeggiator of a part, as Live's Arpeggiator shows its style: the order `arp("0 2 1")` plays the chord's notes in,
// as steps on rows (the chord's lowest note at the bottom) joined by a staircase. A chord the notes show sets the rows;
// an index past it wraps, as upstream's arp does.
import { arpSteps, chordSize } from '../../shared/rack/notePictures.ts';
import { pictureCard } from './picture.ts';
import { drawNoteLane } from './noteLane.ts';
import type { RackComponent } from './types.ts';

const TITLE = "The order arp plays the chord's notes in over one cycle: a step per index, the chord's lowest note at the bottom";

export const arp: RackComponent = {
	method: 'arp',
	claims: ['arp'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'arp', TITLE, (canvas, shown) => {
			const notes = ctx.view.generator?.kind === 'melody' ? ctx.view.generator.notes : [];
			const steps = arpSteps(shown.params[0]?.text ?? '', chordSize(notes));
			canvas.parentElement?.classList.toggle('empty', !steps);
			drawNoteLane(canvas, { blocks: steps?.steps ?? [], rows: steps?.rows ?? 1, stairs: true });
		}).node,
	],
};
