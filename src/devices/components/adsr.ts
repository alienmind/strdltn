// The Amp Envelope card: the envelope of each note drawn left of its knobs, as a synth's amp envelope, with its corners
// under the hand (envelopeEditor.ts). The defaults are superdough's for the part's sound: a synth's, or a sample's.
import { defaultEnvelope, soundOf } from '../../shared/rack/envelopeCard.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { envelopeEditor } from './envelopeEditor.ts';
import { besideKnobs } from './picture.ts';
import type { RackComponent, RackContext } from './types.ts';

function ampEnvelope(card: RackCard, ctx: RackContext): HTMLElement {
	const node = ctx.card(card);
	node.classList.add('adsr-device');
	const sample = ctx.view.drums !== undefined;
	const editor = envelopeEditor(card, defaultEnvelope(sample ? '"sample"' : soundOf(ctx.view.cards)), ctx);
	besideKnobs(node, editor.root);
	ctx.onDispose(editor.dispose);
	return node;
}

export const adsr: RackComponent = {
	method: 'adsr',
	claims: ['adsr'],
	draw: (card, ctx) => [ampEnvelope(card, ctx)],
};
