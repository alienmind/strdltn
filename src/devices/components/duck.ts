// The Duck card: the gain of the orbits it ducks over one cycle, pumping down at each hit of the part and back over
// its attack, drawn over the part's steps. The page has no clock of the song: the cycle is drawn at Strudel's default
// 0.5 cycles a second.
import { duckCurve, duckSettings, hitSteps } from '../../shared/rack/dynamics.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const CYCLE_SECONDS = 2;
const TITLE = 'What Duck does to the orbits it ducks over one cycle: down at each hit of this part by the depth, back up over the attack (drawn at 0.5 cycles a second)';

export const duck: RackComponent = {
	method: 'duck',
	claims: ['duck'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'duck', TITLE, (canvas, shown) => {
			const { cells, hits } = hitSteps(ctx.view.drums?.sequence);
			drawBeatStrip(canvas, { cells, beats: 4, curve: duckCurve(duckSettings(shown), hits, CYCLE_SECONDS) });
		}).node,
	],
};
