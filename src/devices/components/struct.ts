// The rhythm `struct` and `mask` give a part, as a step row: a cell per step of the first cycle of the string
// (`"t ~ t t"`), lit where the notes come through, lower where a long step holds its note.
import { maskCells } from '../../shared/rack/timePictures.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The steps of the first cycle: lit where the notes come through, lower where a long step holds its note';

export const struct: RackComponent = {
	method: 'struct',
	claims: ['struct', 'mask'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'struct', TITLE, (canvas, shown) => {
			const cells = maskCells(shown.params[0]?.text ?? '') ?? [];
			drawBeatStrip(canvas, { cells, beats: cells.length % 4 === 0 && cells.length > 4 ? 4 : 0 });
		}).node,
	],
};
