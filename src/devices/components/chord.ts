// The Chord card: the chords a `chord(...)` plays, one small keyboard per bar with its symbol, the root marked, as
// Live 12's Chord MIDI effect shows its notes. A part whose root is `chord(...)` gets it on its root card.
import { chordBars } from '../../shared/rack/harmony.ts';
import { soundOf } from '../../shared/rack/envelopeCard.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { drawKeyboards } from '../../ui/keyboard.ts';
import { pictureCard } from './picture.ts';
import { soundCard } from './soundCard.ts';
import type { RackComponent, RackContext } from './types.ts';

const TITLE = 'The chord of each bar on a keyboard from C, its root marked. A symbol with no lit keys is one this picture does not know; it still plays';

function chordCard(card: RackCard, ctx: RackContext): HTMLElement {
	return pictureCard(card, ctx, 'chord', TITLE, (canvas, shown) => drawKeyboards(canvas, chordBars(shown.params[0]?.text ?? ''))).node;
}

export const chord: RackComponent = {
	method: 'chord',
	claims: ['chord', 'source'],
	// The root card is the part's first call: a chord, a sound (`s("breaks165")`), or another, drawn the generic way.
	draw: (card, ctx) => {
		if (card.kind === 'chord' || card.title === 'chord') return [chordCard(card, ctx)];
		if (card.title === 's' || card.title === 'sound') return [soundCard(card, soundOf([card]), ctx)];
		return [ctx.card(card)];
	},
};
