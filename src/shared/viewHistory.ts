// The song's central viewport: its four modes and the history Back and Forward walk, as a browser's. A place is added
// on a change of mode and on a jump (a click on a clip's code, a reveal from the Faders view or the Rack), not on every
// move of the cursor. View state: kept for the window, never in the song. See "Central viewport" in
// doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to viewHistory.test.ts first.

export const VIEW_MODES = ['strudel', 'text', 'arrangement', 'session'] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

/** The modes the engine's page draws; text is VS Code's own editor. */
export type PageMode = Exclude<ViewMode, 'text'>;

export const isViewMode = (value: unknown): value is ViewMode => typeof value === 'string' && (VIEW_MODES as readonly string[]).includes(value);

export interface Place {
	/** The song, as a URI string. */
	uri: string;
	mode: ViewMode;
	/** In a code mode, the line (0-based) the cursor was on. */
	line?: number;
}

export interface History {
	places: Place[];
	/** The place shown now. -1 when empty. */
	at: number;
}

/** The most places kept: the oldest go first. */
export const HISTORY_SIZE = 50;

export const emptyHistory = (): History => ({ places: [], at: -1 });

const same = (a: Place | undefined, b: Place): boolean => !!a && a.uri === b.uri && a.mode === b.mode && a.line === b.line;

/** A new place: what was ahead of the current one is dropped, a place equal to the current one is not added twice. */
export function visit(history: History, place: Place): History {
	if (same(history.places[history.at], place)) return history;
	const places = [...history.places.slice(0, history.at + 1), place].slice(-HISTORY_SIZE);
	return { places, at: places.length - 1 };
}

/** One step back or forward, when there is one; the place to show, or undefined. */
export function step(history: History, by: -1 | 1): { history: History; place?: Place } {
	const at = history.at + by;
	if (at < 0 || at >= history.places.length) return { history };
	return { history: { ...history, at }, place: history.places[at] };
}

/** Where Tab goes from a page of the song: the code, the Arrangement, the Session, and round again. */
export function nextSongView(mode: PageMode): PageMode {
	return mode === 'strudel' ? 'arrangement' : mode === 'arrangement' ? 'session' : 'strudel';
}

/** Arrangement and Session swap; from code, Arrangement. */
export function otherSongView(mode: ViewMode): ViewMode {
	return mode === 'arrangement' ? 'session' : 'arrangement';
}
