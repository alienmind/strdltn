// The name of a clip as the user types it, made into one the song can hold: a word of letters and digits, since it is a
// key of the part's clips and a word in its `"<A@4 B@8>"`.
import { CLIP_KEY } from './partClips.ts';

/** Why a name was not taken. */
export const NO_NAME = 'A clip name starts with a letter and has letters and digits';

/** `my verse 2` becomes `myVerse2`; undefined when nothing usable is left, as for `2nd`. */
export function clipName(text: string): string | undefined {
	const words = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
	const name = words.map((word, i) => (i ? word.charAt(0).toUpperCase() + word.slice(1) : word)).join('');
	return CLIP_KEY.test(name) ? name : undefined;
}
