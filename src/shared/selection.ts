// Which parts of a song a selection in an editor covers, for the Rack: a cursor picks the part it stands in, a selection
// over several parts picks each of them, and several selections add up.

/** At most this many Racks are drawn, one under the other: more would not fit the bottom panel. */
export const MAX_RACKS = 4;

/**
 * The indices of `chains` (each with the offsets of its code) that `ranges` touch, in the order of the song. A range of
 * length 0 is a cursor: it picks the part it stands in, its ends included.
 */
export function chainsInRanges(chains: readonly { from: number; to: number }[], ranges: readonly { from: number; to: number }[]): number[] {
	const picked = new Set<number>();
	for (const range of ranges) {
		const from = Math.min(range.from, range.to);
		const to = Math.max(range.from, range.to);
		chains.forEach((chain, i) => {
			const touches = from === to ? chain.from <= from && from <= chain.to : chain.from < to && from < chain.to;
			if (touches) picked.add(i);
		});
	}
	return [...picked].sort((a, b) => a - b);
}
