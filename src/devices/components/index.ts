// The component library of the Rack's page, one file per component named after its method. The order is the order of
// the cards that lead the chain (Notes; Drum Rack, Sequence: the pads pick the rows) and of the head's buttons.
import { _scope } from './_scope.ts';
import { adsr } from './adsr.ts';
import { arp } from './arp.ts';
import { bank } from './bank.ts';
import { begin } from './begin.ts';
import { chord } from './chord.ts';
import { compressor } from './compressor.ts';
import { crush } from './crush.ts';
import { degradeBy } from './degradeBy.ts';
import { delay } from './delay.ts';
import { detune } from './detune.ts';
import { distort } from './distort.ts';
import { duck } from './duck.ts';
import { every } from './every.ts';
import { fast } from './fast.ts';
import { fmi } from './fmi.ts';
import { FX } from './FX.ts';
import { lens } from './lens.ts';
import { lfo } from './lfo.ts';
import { lpf } from './lpf.ts';
import { midi } from './midi.ts';
import { note } from './note.ts';
import { off } from './off.ts';
import { orbit } from './orbit.ts';
import { pan } from './pan.ts';
import { partials } from './partials.ts';
import { penv } from './penv.ts';
import { room } from './room.ts';
import { s } from './s.ts';
import { scale } from './scale.ts';
import { shape } from './shape.ts';
import { struct } from './struct.ts';
import { swing } from './swing.ts';
import { synthPictures } from './synthPictures.ts';
import type { RackComponent } from './types.ts';
import { vowel } from './vowel.ts';
import type { RackCard } from '../../shared/rack/types.ts';

export const COMPONENTS: readonly RackComponent[] = [note, bank, s, begin, chord, scale, adsr, fmi, detune, penv, lpf, crush, shape, distort, compressor, pan, duck, delay, room, orbit, arp, off, swing, fast, struct, degradeBy, every, partials, vowel, lfo, FX, synthPictures, _scope, midi];

/** The component that draws `card`: the picture of what the call did for one with a face, else the one that claims its kind, if any. */
export function componentOf(card: RackCard): RackComponent | undefined {
	return card.face ? lens : COMPONENTS.find((c) => c.draw && c.claims.includes(card.kind));
}
