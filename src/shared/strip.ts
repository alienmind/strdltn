// The strip on top of a song (src/strip/strip.ts): what its page asks the host, and in which order its groups go into the
// menu when the row is too narrow for all of them.
import type { FromControls } from './controls.ts';
import type { OpenedView } from './songKeys.ts';
import type { PageMode } from './viewHistory.ts';

/** What the strip asks: a control of the song, a view, or one of the entries of its menu. */
export type FromStrip =
	| FromControls
	| { type: 'view'; mode: PageMode }
	| { type: 'foldParts'; fold: boolean }
	| { type: 'open'; what: 'sections' | 'settings' | 'clip' | OpenedView };

/** A group of the row that can go. `words` are the names of the views, which leave their icons. */
export type StripFold = 'tools' | 'quantize' | 'words' | 'history' | 'bpm' | 'automation' | 'record';

const ON_A_DESK: readonly StripFold[] = ['tools', 'quantize', 'words', 'history', 'bpm', 'automation', 'record'];
/** A phone has no keyboard for Undo, and its views are in a bar of their own. */
const ON_A_PHONE: readonly StripFold[] = ['tools', 'quantize', 'bpm', 'automation', 'record', 'history'];

/** The groups in the order they leave the row. The views, Play, Stop, the position and the menu stay. */
export const foldOrder = (phone: boolean): readonly StripFold[] => (phone ? ON_A_PHONE : ON_A_DESK);

/**
 * How many groups are folded after the row got another width. `overflows(n)` folds the first `n` and says whether the row
 * is still too long. It starts at what is folded now, so a row that still fits is not touched.
 */
export function foldsNeeded(now: number, most: number, overflows: (folded: number) => boolean): number {
	let folded = Math.min(now, most);
	if (overflows(folded)) {
		while (folded < most && overflows(folded + 1)) folded++;
		return Math.min(folded + 1, most);
	}
	while (folded > 0 && !overflows(folded - 1)) folded--;
	return folded;
}
