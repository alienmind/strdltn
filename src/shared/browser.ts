// Messages between the extension host and the Browser's views. Both sides import this file.
import type { CatalogItem, CategoryId, PlaceId, SavedSearch, UserIndex } from './catalog.ts';
import type { FromControls } from './controls.ts';
import type { GalleryTab } from './gallery.ts';
import type { FromPackImport, ToPackImport } from './packMessages.ts';
import type { PreviewPlan } from './preview.ts';

/**
 * What the Browser shows: the category, the search and the filters. One for all views: the
 * host keeps it and hands it to each of them.
 */
export interface BrowserFilterState {
	category: CategoryId;
	/** A group of the category, picked in the tree under it: `Installed`, a bank, a folder. */
	group?: string;
	/** The category's items in one list, not the places in it. */
	whole?: boolean;
	place?: PlaceId;
	/** The Built-in button of the Library: only built in, only not built in, or both (undefined). */
	builtin?: boolean;
	color?: number;
	query: string;
	chips: string[];
}

/** The one view of the Browser. */
export const BROWSER_VIEW = 'strdltn.browser';

export type ToBrowser =
	| ToPackImport
	| { type: 'init'; items: CatalogItem[]; user: UserIndex; preview: boolean; previewLevel: number; filter: BrowserFilterState; flashEnabled?: boolean; /** The files live in the page: they are downloaded, not shown in a folder. */ downloads?: boolean }
	/** `keeps`: sounds can be kept for a time without a network. */
	| { type: 'items'; items: CatalogItem[]; keeps?: boolean }
	| { type: 'user'; user: UserIndex }
	| { type: 'preview'; on: boolean }
	/** How loud the previews of this page are, 0 to 1. */
	| { type: 'previewLevel'; level: number }
	| { type: 'focusSearch' }
	/** Plays a preview in this page, without the engine. */
	| { type: 'playPreview'; plan: PreviewPlan }
	/** Stops any running Browser preview immediately (e.g. when Stop is pressed in Controls). */
	| { type: 'stopPreview' }
	/** Firmwares currently running in native `fm1-live` (e.g. `['shrub']`). */
	| { type: 'nativeRunning'; ids: string[] }
	/** Experimental setting `strdltn.experimental.fm1Flash` changed. */
	| { type: 'flashEnabled'; on: boolean }
	/** The filter was set by a command: the tree unfolds to it. */
	| { type: 'filter'; filter: BrowserFilterState }
	/** For the pictures of the manual: selects one row, with its details or its menu open, or opens the filters. */
	| { type: 'stage'; details?: boolean; select?: string; filterOpen?: boolean; menu?: boolean }
	/**
	 * A sound hot-swap is locked (`swap`) or ended (undefined). The list shows `ids` in that order with `current` picked,
	 * under a badge with the name the swap started from; Up and Down step, Enter keeps, Escape reverts.
	 */
	| { type: 'hotSwap'; swap?: HotSwapState }
	/** Starts the inline rename of a row (a new track starts in it). */
	| { type: 'rename'; id: string };

/** What the Browser shows while a sound hot-swap is locked. */
export interface HotSwapState {
	kind: 'sound' | 'bank';
	label: string;
	ids: string[];
	current?: string;
}

export type FromBrowser =
	| { type: 'ready' }
	/** Play, Stop or BPM of Music Controls. */
	| FromControls
	| FromPackImport
	/** `index` picks a numbered variation of a sound. */
	| { type: 'play'; id: string; index?: number }
	| { type: 'insert'; id: string; index?: number }
	/** The button of a heading: `.bank("...")`. */
	| { type: 'insertText'; text: string }
	/** A song's code, without its header comments, at the cursor. */
	| { type: 'insertSong'; id: string }
	| { type: 'copy'; id: string; index?: number }
	| { type: 'open'; id: string }
	/** A firmware's screen, in a popup. */
	| { type: 'screen'; id: string }
	/** Opens a firmware's companion web editor (e.g. SHRUB editor, zp12 editor). */
	| { type: 'openEditor'; id: string }
	/** Launches or stops a `.fwsc` firmware (or SHRUB) in native `fm1-live` (240 MHz JIT). */
	| { type: 'runNative'; id: string }
	/** Opens the firmware repositories manager (view/add custom repo URLs). */
	| { type: 'manageRepos' }
	/** Flashes a `.fwsc` firmware directly onto connected M-VAVE FM-1 hardware over USB-MIDI SysEx. */
	| { type: 'flashHardware'; id: string }
	/** Installs an Available firmware into the project, or an Available plugin on this computer. */
	| { type: 'install'; id: string }
	/** Takes an installed plugin off this computer. */
	| { type: 'uninstall'; id: string }
	/** An installed firmware as a file of the project, too. */
	| { type: 'copyToProject'; id: string }
	/** The commands' way to add a plugin: from a file or an address. */
	| { type: 'addPlugin' }
	/** Batch-installs all currently shown Available firmwares into the project. */
	| { type: 'installAll'; ids: string[] }
	/** Fetches the sounds `ids` for a time without a network, or without ids those of the song in front. */
	| { type: 'keepOffline'; ids?: string[]; label: string }
	/** Turns one color on or off for the items. `color` 0 clears every color. */
	| { type: 'color'; ids: string[]; color: number; on: boolean }
	| { type: 'tags'; ids: string[]; add: string[]; remove: string[] }
	| { type: 'renameColor'; color: number; name: string }
	| { type: 'saveSearch'; search: SavedSearch }
	| { type: 'deleteSearch'; name: string }
	| { type: 'setPreview'; on: boolean }
	/** The user changed the filter in this view. */
	| { type: 'filter'; filter: BrowserFilterState }
	/** Ctrl+F in a view without a search field: the Library's field gets the cursor. */
	| { type: 'focusSearch' }
	/** What the list shows now: `places` of its `rows` lead further in. The integration test reads it. */
	| { type: 'state'; filter: BrowserFilterState; results: number; rows: number; places: number; chips: number; filterOpen: boolean; activeTags: number }
	| { type: 'log'; message: string }
	/** The user started dragging a Browser row (`trim`: the `.begin().end()` of a trimmed sample). The host keeps it for the drop relay. */
	| { type: 'dragItem'; id: string; index?: number; trim?: string }
	/** A Browser drag ended; `outside`: let go outside the Browser, so it may have been dropped on the editor or the Mixer. */
	| { type: 'dragEnd'; outside: boolean }
	/** "User manual (PDF)": the PDF of the latest release, in the user's browser. */
	| { type: 'openManual' }
	/** Expands Synths / FM-1 Synths into the full-screen editor-area Synths Gallery tab. */
	| { type: 'openGallery'; tab?: GalleryTab }
	/** The Hot-swap button: lock to the sound under the cursor of the song in front (`strdltn.hotSwap`). */
	| { type: 'hotSwap' }
	/** Up (-1) or Down (+1) while a hot-swap is locked. */
	| { type: 'hotSwapStep'; delta: number }
	/** A click on a row of the hot-swap list. */
	| { type: 'hotSwapPick'; id: string }
	/** Enter keeps the sound, Escape puts the original back. */
	| { type: 'hotSwapEnd'; keep: boolean }
	/** `+` of Songs: a new track in the folder `group` of Songs (the workspace root without one). */
	| { type: 'newTrack'; group?: string }
	/** The inline rename of a song or snippet row was confirmed. `name` is what was typed; `.strudel` is added. */
	| { type: 'rename'; id: string; name: string }
	/** Delete of a song or snippet: asks first, stops the song if it plays, moves the file to the trash. */
	| { type: 'delete'; id: string }
	/** Reveal a song or snippet in VS Code's Explorer, or (`os`) in the system's file manager. */
	| { type: 'reveal'; id: string; os: boolean }
	/** Copies the full path of a song or snippet file. */
	| { type: 'copyPath'; id: string };
