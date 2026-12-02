// The smallest single splice that turns one list into another, by keys: the Browser sends a pack's new sounds, not the
// whole catalog again (about 1 MB) each time a pack grows.

export interface Splice<T> {
	start: number;
	deleteCount: number;
	items: T[];
}

/** The splice from `before` to `after`, compared by `before`'s and `after`'s keys (same length as their lists). */
export function spliceOf<T>(beforeKeys: readonly string[], after: readonly T[], afterKeys: readonly string[]): Splice<T> {
	let start = 0;
	const max = Math.min(beforeKeys.length, afterKeys.length);
	while (start < max && beforeKeys[start] === afterKeys[start]) start++;
	let tail = 0;
	while (tail < max - start && beforeKeys[beforeKeys.length - 1 - tail] === afterKeys[afterKeys.length - 1 - tail]) tail++;
	return { start, deleteCount: beforeKeys.length - start - tail, items: after.slice(start, after.length - tail) };
}

/** `list` with the splice applied, as a new list. */
export function applySplice<T>(list: readonly T[], splice: Splice<T>): T[] {
	return [...list.slice(0, splice.start), ...splice.items, ...list.slice(splice.start + splice.deleteCount)];
}
