// The Delay's echoes, as Live's Echo shows its taps: the hit, then an echo each delay time, each one feedback times
// the last, on a grid of beats (a quarter cycle) when the code counts in cycles (`delaysync`), of quarter seconds
// when it counts in seconds (`delaytime`): the page does not know the song's tempo.
import { delaySettings, delayTaps } from '../../shared/rack/sendPictures.ts';
import { drawBeatStrip } from '../../ui/beatStrip.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TAPS = 8;
const TITLE = 'The hit and its echoes, one a cell, each feedback times the last. Lines every beat (delaysync, in cycles) or every quarter second (delaytime)';

export const delay: RackComponent = {
	method: 'delay',
	claims: ['delay'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'delay', TITLE, (canvas, shown) => {
			const settings = delaySettings(shown);
			// The grid: a beat is a quarter cycle; in seconds a line every quarter second.
			const beats = (TAPS * settings.time) / 0.25;
			drawBeatStrip(canvas, { cells: delayTaps(settings, TAPS), beats: beats < TAPS ? beats : 0 });
		}).node,
	],
};
