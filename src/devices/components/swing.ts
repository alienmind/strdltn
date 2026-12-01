// The groove of `swing` and `swingBy`, as a groove of Live's Groove Pool: the cycle cut into its slices, the straight
// places of two steps a slice faint, and where the swing puts them in the track color: the second step of each slice
// later by half the amount.
import { grooveOf, grooveSteps } from '../../shared/rack/timePictures.ts';
import { pictureCard } from './picture.ts';
import { drawNoteLane } from './noteLane.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The groove over one cycle: two steps a slice, straight ones faint, the swung ones in the track color. The second step of each slice comes later by half the amount';

export const swing: RackComponent = {
	method: 'swing',
	claims: ['swing', 'swingBy'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'swing', TITLE, (canvas, shown) => {
			const { amount, slices } = grooveOf(shown);
			const steps = grooveSteps(amount, slices);
			const width = 0.5 / Math.max(1, slices) / 2;
			drawNoteLane(canvas, {
				blocks: steps.map((s) => ({ begin: s.swung, end: s.swung + width, row: 0 })),
				ghosts: steps.map((s) => ({ begin: s.straight, end: s.straight + width, row: 0 })),
				rows: 1,
			});
		}).node,
	],
};
