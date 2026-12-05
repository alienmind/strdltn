// The Compressor card: its transfer curve left of its knobs, as Live's Compressor shows it: input level across and
// output level up, from -60 to 0 dB, the threshold marked, the knee rounding the corner.
import { compressorCurve, compressorSettings } from '../../shared/rack/dynamics.ts';
import { drawTransfer } from '../../ui/transfer.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'What the Compressor does: input level across, output level up, in dB from -60 to 0. The line marks the threshold; above it the level rises by 1/ratio. The browser adds its own makeup gain, not drawn';

export const compressor: RackComponent = {
	method: 'compressor',
	claims: ['compressor'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'compressor', TITLE, (canvas, shown) => {
			const settings = compressorSettings(shown);
			drawTransfer(canvas, { points: compressorCurve(settings), range: [-60, 0], grid: [-48, -36, -24, -12], marks: [settings.threshold] });
		}).node,
	],
};
