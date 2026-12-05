// The Shape card: superdough's waveshaper as its transfer curve left of its knobs (input level across, output level
// up, the straight line dashed under it), following Amount and Volume in the hand.
import { playedValue } from '../../shared/rack/played.ts';
import { shapeCurve } from '../../shared/rack/shapers.ts';
import { drawTransfer } from '../../ui/transfer.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'What Shape does to the sound: input level across, output level up. The dashed line is no change; more amount bends it harder';

export const shape: RackComponent = {
	method: 'shape',
	claims: ['shape'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'shape', TITLE, (canvas, shown) => {
			const points = Math.max(33, Math.round(canvas.clientWidth));
			drawTransfer(canvas, { points: shapeCurve(playedValue(shown, 'shape') ?? 0, playedValue(shown, 'shapevol') ?? 1, points), range: [-1, 1], grid: [0] });
		}).node,
	],
};
