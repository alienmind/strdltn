// The Duck card: the gain of the orbits it ducks over one cycle, pumping down at each hit of the part and back over
// its attack, drawn over the part's steps, one cycle as long as the song's (`RackView.cps`).
import { duckCurve, duckSettings, hitSteps } from '../../shared/rack/dynamics.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import { songCps, type RackComponent } from './types.ts';

const TITLE = "What Duck does to the orbits it ducks over one cycle: down at each hit of this part by the depth, back up over the attack (at the song's tempo)";

export const duck: RackComponent = {
	method: 'duck',
	claims: ['duck'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'duck', TITLE, (canvas, shown) => {
			const { cells, hits } = hitSteps(ctx.view.drums?.sequence);
			drawBeatStrip(canvas, { cells, beats: 4, curve: duckCurve(duckSettings(shown), hits, 1 / songCps(ctx.view)) });
		}).node,
	],
};
