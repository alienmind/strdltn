// The tabs of the window, and the text editor a host may have of its own beside our Strudel editor.
import type { FunctionDoc } from '../../shared/catalog';
import type { Place } from './place';
import type { Disposable, On } from './signal';
import type { Song, SongEdit } from './song';

/** `song` is our Strudel editor, `text` is the text editor of the host. */
export type EditorKind = 'song' | 'text';

export interface Tab {
	readonly title: string;
	/** The file it shows. Undefined for a page of the tool and for what only the host knows. */
	readonly place?: Place;
	/** Undefined for an editor that is neither: a player, a picture. */
	readonly editor?: EditorKind;
	readonly unsaved: boolean;
	close(): Promise<void>;
}

export interface Tabs {
	readonly all: readonly Tab[];
	/** The one the user works in. */
	readonly front: Tab | undefined;
	/** Opens a file or brings its tab to the front. Without `editor` in the one the user chose for such files. */
	show(place: Place, editor?: EditorKind): Promise<void>;
	/** Shows the file in the other editor, where its tab is now. */
	swap(place: Place, editor: EditorKind): Promise<void>;
	/** A tab came, went, moved or got to the front. */
	onChange: On<void>;
}

/** Where a selection starts and where its cursor is, as offsets in the text of the song. */
export interface TextSelection {
	anchor: number;
	head: number;
}

/** A song in the text editor of the host. */
export interface TextView {
	readonly song: Song;
	/** The main one is the first. */
	readonly selections: readonly TextSelection[];
	/** As typed: one step of undo, and the cursors move with the text. */
	edit(edits: readonly SongEdit[]): Promise<boolean>;
	/** Gives it the focus. */
	focus(): Promise<void>;
}

/** Only songs: another file in such an editor is not in here. A host without a text editor has none. */
export interface TextViews {
	readonly front: TextView | undefined;
	readonly shown: readonly TextView[];
	/** With `at`, its cursor goes there and is scrolled into sight. */
	open(song: Song, at?: number): Promise<void>;
	onFront: On<void>;
	onSelect: On<TextView>;
	/** Folds or unfolds every part in the one in front. */
	fold(on: boolean): Promise<void>;
	/** Adds what only such an editor needs from its host: help on functions, and the buttons, marks and folds of the parts. */
	extend(needs: TextNeeds): Disposable;
}

export interface TextNeeds {
	docs(): readonly FunctionDoc[];
	/** The slider that waits for a knob, by where its number starts. */
	waiting(song: Song): number | undefined;
	onWaiting: On<Song>;
	/** A click on the line of a slider: it takes a knob, or loses the one it has. */
	learn(song: Song, from: number): void;
	/** An item dragged from the Browser is dropped at an offset. Without an id it is the one the drag began with. */
	dropped(song: Song, offset: number, item: { id?: string; index?: number }): Promise<SongEdit[] | undefined>;
}

/** What is wrong with a song. The host lists it and marks the place, where it has a list and marks. */
export interface Problems {
	/** One per song. Without offsets it is about the whole song. Undefined takes it away. */
	show(song: Song, problem: { message: string; from?: number; to?: number } | undefined): void;
}
