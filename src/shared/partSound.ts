// The sound of a melody part, `.s("sawtooth")`: read for the Sound button of the clip editor and for the keys played by
// hand, and written when another one is picked.
import { literalOf } from './callSpine.ts';
import type { CatalogItem } from './catalog.ts';
import { type ClipSource, partCalls, type TextEdit } from './clip.ts';

export interface PartSound {
	/** As written: a name, or a pattern of names. Undefined without `.s()`, when Strudel plays a triangle. */
	name?: string;
	/** Why another one cannot be written. */
	reason?: string;
	/** What another name replaces, or where a new `.s()` goes. */
	place?: { from: number; to: number; fresh?: boolean };
}

/** One name, and no pattern of names. */
export const isPlainSound = (name: string | undefined): name is string => !!name && /^[\w-]+(:\d+)?$/.test(name);

export function readPartSound(code: string, { chain, callEnd }: Pick<ClipSource, 'chain' | 'callEnd'>): PartSound {
	const calls = partCalls(code, chain);
	if (!calls) return { reason: 'the part is built by code' };
	// The last one wins, as in Strudel.
	const call = calls.findLast(({ name }) => name === 's' || name === 'sound');
	if (!call) return callEnd === undefined ? { reason: 'the part is built by code' } : { place: { from: callEnd, to: callEnd, fresh: true } };
	const literal = literalOf(code, call.args[0]);
	if (!literal || call.args.length !== 1) return { reason: 'its sound comes from code' };
	return { name: literal.text, place: { from: literal.from, to: literal.to } };
}

/** Sound `name` in the part. */
export function partSoundEdits({ place, reason }: PartSound, name: string): { edits: TextEdit[] } | { refused: string } {
	if (!place) return { refused: reason ?? 'the part has no sound to write' };
	return { edits: [{ from: place.from, to: place.to, insert: place.fresh ? `.s("${name}")` : name }] };
}

/** What a melody can be played with: the synths, the wavetables, the piano and the soundfonts. */
export function melodySounds(items: readonly CatalogItem[]): CatalogItem[] {
	const rank = (item: CatalogItem) => (item.group === 'Synths' ? 0 : item.group === 'Soundfonts' ? 2 : 1);
	return items
		.filter((item) => item.kind === 'sound' && (item.category === 'sounds' || item.sound === 'piano') && isPlainSound(item.sound) && !item.bank)
		.sort((a, b) => rank(a) - rank(b) || a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
}
