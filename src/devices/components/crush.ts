// The crush card: a sine before (dashed) and after superdough's bit crusher, the stair steps of its bits, left of the
// Bits knob and following it in the hand.
import { playedValue } from '../../shared/rack/played.ts';
import { crushWave } from '../../shared/rack/shapers.ts';
import { drawWave } from '../../ui/wave.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'What crush does to a sine (dashed): its level rounded to the steps of the bits. Fewer bits, fewer steps';

export const crush: RackComponent = {
	method: 'crush',
	claims: ['crush'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'crush', TITLE, (canvas, shown) => {
			const { before, after } = crushWave(playedValue(shown, 'crush#0') ?? playedValue(shown, 'crush') ?? 16, Math.max(65, Math.round(canvas.clientWidth)));
			drawWave(canvas, { values: after, ghost: before, range: [-1.1, 1.1], grid: [0] });
		}).node,
	],
};
