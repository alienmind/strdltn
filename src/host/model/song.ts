// The text of a song, or of any text file the user can edit. Offsets count in the text with `\n` line endings, whatever the
// file has: a host turns them into what its own editor takes, and nobody else thinks of lines, columns or `\r\n`.
import type { TextEdit } from '../../shared/sync';
import type { Place } from './place';
import type { On } from './signal';

export type SongEdit = TextEdit;

export interface Song {
	readonly place: Place;
	/** Its `place.key`. */
	readonly key: string;
	/** The name of its file, or the one it would get. */
	readonly name: string;
	/** It has no file of the user's yet: a demo, a new song. Its `place` is a name for it and nothing is there. */
	readonly unsaved: boolean;
	readonly text: string;
	/** Goes up with each change of the text. */
	readonly version: number;
	/** False for a readme or a settings file the user has open. */
	readonly strudel: boolean;
	readonly closed: boolean;
	/** One step of undo. The offsets of all edits are in the text as it is now. False when the text was not changed. */
	edit(edits: readonly SongEdit[]): Promise<boolean>;
	save(): Promise<boolean>;
}

export interface SongChange {
	song: Song;
	/** What changed, with offsets in the text before. */
	edits: readonly SongEdit[];
	/** When it came from the undo or the redo of the editor. */
	by?: 'undo' | 'redo';
}

/** The songs that are open: in sight, or read by the tool. */
export interface Songs {
	readonly open: readonly Song[];
	/** The open one at a place, or by its key. */
	find(place: Place | string): Song | undefined;
	/** The song of a file. It opens without being shown. Fails when there is no such file. */
	read(place: Place): Promise<Song>;
	/** A new song without a file of the user's yet. */
	create(text: string): Promise<Song>;
	/**
	 * Asks where an unsaved song goes, with `name` for its file. What shows it goes on with the file. Undefined when the
	 * user leaves the question.
	 */
	saveAs(song: Song, name: string): Promise<Place | undefined>;
	/** Moves its file, and what shows it follows. */
	rename(from: Place, to: Place): Promise<boolean>;
	onChange: On<SongChange>;
	onClose: On<Song>;
}
