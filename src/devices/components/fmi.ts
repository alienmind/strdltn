// The FM card: one cycle of the carrier as the modulator bends it at the index and ratio of the knobs, the plain wave
// dashed behind it, left of the knobs and following them in the hand. As Live's Operator draws its operators' result.
import { fmSettings, fmWave } from '../../shared/rack/sourcePictures.ts';
import { drawWave } from '../../ui/wave.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'One cycle of the sound (the plain wave dashed) bent by the modulator: more index (fmi), more bends; the ratio (fmh) sets how many';

export const fmi: RackComponent = {
	method: 'fmi',
	claims: ['fmi'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'fmi', TITLE, (canvas, shown) => {
			const points = Math.max(65, Math.round(canvas.clientWidth));
			const settings = fmSettings(shown);
			drawWave(canvas, { values: fmWave(settings, points), ghost: fmWave({ ...settings, index: 0 }, points), range: [-1.1, 1.1], grid: [0] });
		}).node,
	],
};
