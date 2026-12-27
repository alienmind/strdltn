// The Delay's echoes, as Live's Echo shows its taps: the hit, then an echo each delay time, each one feedback times
// the last, on a grid of beats (a quarter cycle) of the song's tempo (`RackView.cps`); `delaytime` in seconds is
// put on that grid.
import { delayCycles, delaySettings, delayTaps } from '../../shared/rack/sendPictures.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import { songCps, type RackComponent } from './types.ts';

const TAPS = 8;
const TITLE = "The hit and its echoes, one a cell, each feedback times the last. Lines every beat of the song's tempo";

export const delay: RackComponent = {
	method: 'delay',
	claims: ['delay'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'delay', TITLE, (canvas, shown) => {
			const settings = delaySettings(shown);
			// The grid: a beat is a quarter cycle.
			const beats = (TAPS * delayCycles(settings, songCps(ctx.view))) / 0.25;
			drawBeatStrip(canvas, { cells: delayTaps(settings, TAPS), beats: beats < TAPS ? beats : 0 });
		}).node,
	],
};
