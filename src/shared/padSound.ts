// The note a pad plays (src/webview/padTap.ts).
import { drumBase } from './gmDrums.ts';

export interface TapAsked {
	/** The part's label as the engine has it, and a sound of its drum machine. */
	part: string;
	sound: string;
	bank?: string;
}

/** The pads of a part come on screen: their samples are wanted before the first tap. */
export interface PadsAsked {
	part: string;
	sounds: string[];
	bank?: string;
}

/**
 * The value superdough gets: the part's own note of that sound, else any note of the part with the sound of the pad, else
 * the sound alone. `notes`: the values the part plays now.
 */
export function tapValue({ sound, bank }: TapAsked, notes: readonly unknown[]): Record<string, unknown> {
	const played = notes.filter((note): note is Record<string, unknown> & { s: string } => !!note && typeof note === 'object' && typeof (note as { s?: unknown }).s === 'string');
	const own = played.find((note) => drumBase(note.s) === drumBase(sound));
	if (own) return { ...own };
	const [like] = played;
	if (!like) return { s: sound, ...(bank ? { bank } : {}) };
	// The number of the other sound's sample, and its pitch, are not this one's.
	const { n: _n, note: _note, ...rest } = like;
	return { ...rest, s: sound, ...(bank ? { bank } : {}) };
}
