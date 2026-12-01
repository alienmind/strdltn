// The component library of the Rack's page, one file per component named after its method. The order is the order of
// the cards that lead the chain (Notes; Drum Rack, Sequence: the pads pick the rows) and of the head's buttons.
import { _scope } from './_scope.ts';
import { bank } from './bank.ts';
import { begin } from './begin.ts';
import { distort } from './distort.ts';
import { lpf } from './lpf.ts';
import { midi } from './midi.ts';
import { note } from './note.ts';
import { s } from './s.ts';
import type { RackComponent } from './types.ts';

export const COMPONENTS: readonly RackComponent[] = [note, bank, s, begin, lpf, distort, _scope, midi];

/** The component that draws cards of `kind`, if any: else the card is generic. */
export function componentOf(kind: string): RackComponent | undefined {
	return COMPONENTS.find((c) => c.draw && c.claims.includes(kind));
}
