// How many times a cycle `fast` and `slow` play the pattern, as a clip's x2 and /2 in Live: the cycle as a bar with a
// block per copy of the pattern. `fast(3)` is three blocks, `slow(2)` one block that the cycle ends halfway through.
import { repeatBar, repeatsOf } from '../../shared/rack/timePictures.ts';
import { pictureCard } from './picture.ts';
import { drawNoteLane } from './noteLane.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'One cycle: a block per time the pattern plays in it. slow cuts the block where the cycle ends';

export const fast: RackComponent = {
	method: 'fast',
	claims: ['fast', 'slow'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'fast', TITLE, (canvas, shown) => {
			const repeats = repeatsOf(shown);
			const copies = repeatBar(repeats?.times ?? 1);
			// A slow copy runs on past the cycle: its whole length is drawn faint.
			const ghosts = repeats && repeats.times < 1 ? [{ begin: 0, end: 1, row: 0 }] : [];
			drawNoteLane(canvas, { blocks: copies.map((c) => ({ ...c, row: 0 })), ghosts, rows: 1 });
		}).node,
	],
};
