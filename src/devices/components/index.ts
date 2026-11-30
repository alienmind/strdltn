// The component library of the Rack's page, one file per component named after its method. The order is the order of
// the generator cards (Notes, Euclid, Drum Rack) and of the head's buttons.
import { _scope } from './_scope.ts';
import { euclid } from './euclid.ts';
import { lpf } from './lpf.ts';
import { midi } from './midi.ts';
import { note } from './note.ts';
import { s } from './s.ts';
import type { RackComponent } from './types.ts';

export const COMPONENTS: readonly RackComponent[] = [note, euclid, s, lpf, _scope, midi];

/** The component that draws cards of `kind`, if any: else the card is generic. */
export function componentOf(kind: string): RackComponent | undefined {
	return COMPONENTS.find((c) => c.draw && c.claims.includes(kind));
}
