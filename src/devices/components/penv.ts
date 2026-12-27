// The Pitch Envelope card: how the pitch moves over a note, as an envelope whose height is semitones off the note
// (upside down when `penv` is negative), left of the knobs and following them in the hand.
import { envelopeCorners, fittedScale } from '../../shared/envelope.ts';
import { pitchAt, pitchEnvelope } from '../../shared/rack/sourcePictures.ts';
import { drawEnvelope } from '../../ui/envelope.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The pitch over a note, in semitones off the note: up over the attack, back over the decay, down again on release';

/** The longest time of each stage, as the pitch envelope's knobs turn. */
const MOST = { attack: 2, decay: 2, release: 2 };

export const penv: RackComponent = {
	method: 'penv',
	claims: ['penv'],
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'penv', TITLE, (canvas, shown) => {
			const envelope = pitchEnvelope(shown);
			drawEnvelope(canvas, { corners: envelopeCorners(envelope.adsr, fittedScale(envelope.adsr, MOST)), inverted: envelope.semitones < 0 });
			const round = (v: number) => Math.round(v * 10) / 10;
			canvas.title = `The pitch over a note: from ${round(pitchAt(envelope, 0))} to ${round(pitchAt(envelope, 1))} semitones off the note, back at ${round(pitchAt(envelope, envelope.adsr.sustain))} while held`;
		}).node,
	],
};
