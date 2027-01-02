// The neighbouring calls picked in the form of "Make a shared device", by taps: the first tap picks one, a tap beside them
// takes in all up to there, a tap on an end leaves it out.
export interface ShareRange {
	first: number;
	last: number;
}

/** The range after a tap on `at`. Undefined: nothing is picked. */
export function tapRange(range: ShareRange | undefined, at: number): ShareRange | undefined {
	if (!range) return { first: at, last: at };
	const { first, last } = range;
	if (at < first) return { first: at, last };
	if (at > last) return { first, last: at };
	if (first === last) return undefined;
	return at === first ? { first: first + 1, last } : { first, last: at === last ? last - 1 : at };
}

/** From the first to the last call of `card`. */
export function rangeOfCard(calls: readonly { card: string }[], card: string | undefined): ShareRange | undefined {
	const at = calls.flatMap((call, i) => (call.card === card ? [i] : []));
	const [first] = at;
	return first === undefined ? undefined : { first, last: at.at(-1) ?? first };
}
