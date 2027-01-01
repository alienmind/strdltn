// The pads of a drum part as its Drum Rack shows them, for the clip window.
import type { CatalogItem } from '../catalog.ts';
import { drumKit } from '../generator.ts';
import { readPads } from '../padMap.ts';
import type { PadView } from '../padTaps.ts';
import { padSounds, withNotes } from './drums.ts';

/** `sounds`: the rows of the part's pattern. */
export function padViews(code: string, chain: number, bank: string | undefined, sounds: string[], catalog: readonly CatalogItem[]): PadView[] {
	const shown = padSounds({ drumRack: { sounds, kit: drumKit(catalog, bank) } });
	return withNotes(shown, sounds, readPads(code, chain));
}
