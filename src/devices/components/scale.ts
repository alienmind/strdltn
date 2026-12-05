// The Scale card: a keyboard from C with the notes of the part's scale lit and its root marked, as Live 12's scale
// awareness shows it. A pattern of scales shows its first.
import { scaleKeys } from '../../shared/rack/harmony.ts';
import { drawKeyboards } from '../../ui/keyboard.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = "The notes of the part's scale on a keyboard from C, its root marked. For a pattern of scales, the first";

export const scale: RackComponent = {
	method: 'scale',
	claims: ['scale'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'scale', TITLE, (canvas, shown) => {
			const text = shown.params[0]?.text ?? '';
			drawKeyboards(canvas, [scaleKeys(text) ?? { label: text, lit: [] }]);
		}).node,
	],
};
