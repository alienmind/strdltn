// Which Racks get the part's spectrum and wave. The Devices page says which Racks it has in sight (not scrolled away,
// not folded, the page shown); the host asks the engine only for their parts, since every frame crosses the engine,
// the host, the workbench and the page.

/** A list of chains as the page sends it: the same set in any order gives the same key, so only a change is sent. */
export function chainsKey(chains: Iterable<number>): string {
	return [...chains].sort((a, b) => a - b).join(',');
}

/**
 * The `chains` of a `rackSpectrum` message, which crossed from the page: a list of whole numbers. Anything else, or none,
 * is undefined, which means none: every Rack shown wants frames.
 */
export function chainsInSight(value: unknown): number[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.every((chain) => Number.isInteger(chain)) ? (value as number[]) : undefined;
}

/**
 * One engine label per Rack, in the Racks' order; '' for a Rack out of sight or whose part has no label. A frame finds
 * its Rack by the place of its label. `inSight` undefined: every Rack.
 */
export function spectrumLabels(chains: readonly number[], inSight: readonly number[] | undefined, label: (chain: number) => string | undefined): string[] {
	return chains.map((chain) => (!inSight || inSight.includes(chain) ? (label(chain) ?? '') : ''));
}
