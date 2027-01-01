// Whether a Rack sent again draws the same as the one on the page. The host sends the Racks again on a poll, on a
// clock tick and on every edit of the song, also an edit in another part, which moves only the code offsets of the
// cards below it. Building a Rack again costs its knobs, pictures and loops, and a knob in the hand would be lost.
import type { RackView } from '../devices.ts';

/**
 * The view without `tapped`, which the page shows with no redraw: a pad must stay under the finger that plays it. And
 * with every place in the code set to 0: a call's and an argument's `from` and `to`, a missing argument's
 * `insert.at`, a bypassed card's `comment`. The page writes by card and param, not by offset. A `from`, `to` or `at`
 * anywhere else (a pad named `at`) is data the page draws, and counts.
 */
function withoutOffsets(view: RackView): RackView {
	return {
		...view,
		tapped: undefined,
		cards: view.cards.map((card) => ({
			...card,
			calls: card.calls.map((call) => ({ ...call, from: 0, to: 0, ...(call.followed ? { followed: { ...call.followed, after: 0 } } : {}) })),
			params: card.params.map((param) => ({ ...param, from: param.from && 0, to: param.to && 0, insert: param.insert && { ...param.insert, at: 0 }, list: param.list && { ...param.list, from: 0, to: 0 } })),
			comment: card.comment && { ...card.comment, from: 0, to: 0 },
			mapPlace: card.mapPlace && { ...card.mapPlace, from: 0, to: 0 },
		})),
	};
}

/** Equal as JSON data; a key holding undefined counts as missing. */
function sameData(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameData(item, b[i]));
	const left = a as Record<string, unknown>;
	const right = b as Record<string, unknown>;
	const keys = (o: Record<string, unknown>) => Object.keys(o).filter((key) => o[key] !== undefined);
	const leftKeys = keys(left);
	if (leftKeys.length !== keys(right).length) return false;
	return leftKeys.every((key) => sameData(left[key], right[key]));
}

/** The same cards, song, state and pictures; only where they are in the code may differ. */
export function sameRackView(a: RackView, b: RackView): boolean {
	return sameData(withoutOffsets(a), withoutOffsets(b));
}
