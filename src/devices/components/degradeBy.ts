// The chance cards (`degradeBy`, `sometimesBy`, `often`, `rarely`...): over the steps the part plays, how likely each
// is to play (a drop) or to be changed, as Live 12's note chance and Elektron's probability show it.
import { chanceOf, CHANCE_KINDS } from '../../shared/rack/chance.ts';
import { hitSteps } from '../../shared/rack/dynamics.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

export const degradeBy: RackComponent = {
	method: 'degradeBy',
	claims: CHANCE_KINDS,
	draw: (card, ctx) => {
		const drops = chanceOf(card)?.drops ?? true;
		const title = drops ? 'How likely each step is to play: the rest are dropped at random' : 'How likely each step is to be changed by the function: the rest play as written';
		return [
			pictureCard(card, ctx, 'chance', title, (canvas, shown) => {
				const chance = chanceOf(shown);
				const share = chance ? (chance.drops ? 1 - chance.chance : chance.chance) : 1;
				const { cells } = hitSteps(ctx.view.drums?.sequence);
				const values = cells.map((v) => (v > 0 ? v * share : 0));
				drawBeatStrip(canvas, { cells: values, beats: 4, ...(cells.length <= 8 ? { labels: values.map((v) => (v > 0 ? `${Math.round(v * 100)}%` : '')) } : {}) });
			}).node,
		];
	},
};
