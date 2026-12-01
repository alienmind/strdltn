// The Reverb's tail, as Live's Reverb draws its decay: the level of the reverb after a hit, rising over the fade-in and
// falling 60 dB by the size, the dashed curve at full mix and the solid one at the card's mix. Seconds across, the level
// in dB up (60 dB), so the fall is a straight line whose length is the size.
import { decibelHeight, reverbTail, roomSettings } from '../../shared/rack/sendPictures.ts';
import { drawWave } from '../../ui/wave.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The reverb after a hit, over time: it fades in, then falls 60 dB by the size (seconds) and stops at one and a half times it. Level in dB. Dashed at full mix, solid at this mix';

export const room: RackComponent = {
	method: 'room',
	claims: ['room'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'room', TITLE, (canvas, shown) => {
			const settings = roomSettings(shown);
			// The axis holds the whole tail, and at least three seconds so sizes compare.
			const seconds = Math.max(3, settings.size * 1.5);
			const points = Math.max(32, Math.round(canvas.clientWidth / 2));
			const tail = (mix: number) => reverbTail({ ...settings, mix }, seconds, points).map((level) => decibelHeight(level));
			drawWave(canvas, { values: tail(settings.mix), ghost: tail(1), range: [0, 1] });
		}).node,
	],
};
