// Which parts of a song a selection in an editor covers, for the Rack and the Faders: a cursor picks the part it stands
// in, a selection over several parts picks each of them, and several selections add up.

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

/**
 * The parts chosen before an edit, found again in the song as it is now: at their place when the name there is the
 * same (two parts may share a name), else by name, else by place. In the order of the song, once each; none when none
 * is found.
 */
export function foundChains(chosen: readonly { name: string; chain: number }[], chains: readonly { name: string }[]): number[] {
	const found = chosen.flatMap((s) => {
		if (chains[s.chain]?.name === s.name) return [s.chain];
		const byName = chains.findIndex((c) => c.name === s.name);
		return byName >= 0 ? [byName] : s.chain < chains.length ? [s.chain] : [];
	});
	return [...new Set(found)].sort((a, b) => a - b);
}

/** `foundChains`, and the first part when none is found: the Rack always shows a part. */
export function chosenChains(chosen: readonly { name: string; chain: number }[], chains: readonly { name: string }[]): number[] {
	const found = foundChains(chosen, chains);
	return found.length ? found : chains.length ? [0] : [];
}
