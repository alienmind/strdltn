// The condition cards (`every`, `firstOf`, `lastOf`): a strip of cycles from the first, lit in the cycles the function
// applies in, as Elektron's trig conditions (1:4) show it.
import { CONDITION_KINDS, conditionCycles } from '../../shared/rack/chance.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const CYCLES = 8;
const TITLE = 'The cycles the function applies in, from the first: lit where it does';

export const every: RackComponent = {
	method: 'every',
	claims: CONDITION_KINDS,
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'every', TITLE, (canvas, shown) => {
			const lit = conditionCycles(shown, CYCLES) ?? [];
			drawBeatStrip(canvas, { cells: lit.map((on) => (on ? 1 : 0)), beats: 0, labels: lit.map((_, i) => String(i + 1)) });
		}).node,
	],
};
