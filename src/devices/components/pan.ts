// The pan card: the part's place in the stereo as a dot from left to right, left of the knob and following it.
import { panOf } from '../../shared/rack/sourcePictures.ts';
import { drawField } from '../../ui/field.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'Where the part sits in the stereo: 0 left, 0.5 the middle, 1 right';

export const pan: RackComponent = {
	method: 'pan',
	claims: ['pan'],
	draw: (card, ctx) => [pictureCard(card, ctx, 'pan', TITLE, (canvas, shown) => drawField(canvas, { dots: [{ x: panOf(shown) * 2 - 1, y: 0 }] })).node],
};
