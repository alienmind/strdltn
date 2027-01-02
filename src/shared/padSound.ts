// The note a pad or a key plays (src/webview/padTap.ts).
import { drumBase } from './gmDrums.ts';

export interface TapAsked {
	/** The part's label as the engine has it, and a sound of its drum machine. */
	part: string;
	/** Of a key: the part's sound, or nothing when only the song knows it. */
	sound: string;
	bank?: string;
	/** A key of a keyboard: its MIDI note. */
	note?: number;
	/** How hard, 0 to 1. Missing: as the note it copies. */
	velocity?: number;
}

/** The pads of a part come on screen: their samples are wanted before the first tap. */
export interface PadsAsked {
	part: string;
	sounds: string[];
	bank?: string;
	/** The keys of a keyboard instead: the samples of the part's sound for these MIDI notes. */
	notes?: number[];
}

/**
 * The value superdough gets: the part's own note of that sound, else any note of the part with the sound of the pad, else
 * the sound alone. `notes`: the values the part plays now.
 */
export const tapValue = (asked: TapAsked, notes: readonly unknown[]): Record<string, unknown> => ({ ...likePlayed(asked, notes), ...(asked.velocity === undefined ? {} : { velocity: asked.velocity }) });

function likePlayed({ sound, bank }: TapAsked, notes: readonly unknown[]): Record<string, unknown> {
	const played = notes.filter((note): note is Record<string, unknown> & { s: string } => !!note && typeof note === 'object' && typeof (note as { s?: unknown }).s === 'string');
	const own = played.find((note) => drumBase(note.s) === drumBase(sound));
	if (own) return { ...own };
	const [like] = played;
	if (!like) return { s: sound, ...(bank ? { bank } : {}) };
	// The number of the other sound's sample, and its pitch, are not this one's.
	const { n: _n, note: _note, ...rest } = like;
	return { ...rest, s: sound, ...(bank ? { bank } : {}) };
}

/** What Strudel plays for notes with no sound. */
const PLAIN = 'triangle';

/**
 * The value of a key: a note the part plays, with the pitch of the key, so it goes through the part's effects. `sound`: the
 * part's as the code has it now, which is newer than what was evaluated. `notes`: the values the part plays.
 */
export function keyValue({ sound, note, velocity }: { sound: string; note: number; velocity?: number }, notes: readonly unknown[]): Record<string, unknown> {
	const like = notes.find((value): value is Record<string, unknown> => !!value && typeof value === 'object');
	// `freq` wins over `note` in superdough.
	const { note: _note, freq: _freq, ...rest } = like ?? {};
	return { ...rest, s: sound || (typeof rest.s === 'string' && rest.s) || PLAIN, note, ...(velocity === undefined ? {} : { velocity }) };
}
