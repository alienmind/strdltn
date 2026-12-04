// The Unison card: the voices of a supersaw as dots, across from left to right as `spread` puts them in the stereo and
// up and down as `detune` tunes them around the note, left of the knobs and following them in the hand.
import { unisonVoices } from '../../shared/rack/sourcePictures.ts';
import { drawField } from '../../ui/field.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The voices (unison): across, where spread puts each in the stereo; up and down, how detune tunes it around the note';

export const detune: RackComponent = {
	method: 'detune',
	claims: ['detune'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'detune', TITLE, (canvas, shown) => {
			const voices = unisonVoices(shown);
			const widest = Math.max(0.001, ...voices.map((v) => Math.abs(v.pitch)));
			drawField(canvas, { dots: voices.map((v) => ({ x: v.pan, y: v.pitch / widest })) });
		}).node,
	],
};
