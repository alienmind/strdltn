// Which strips the Faders view shows: the Master strip always, and the strips of the parts that the cursor or the
// selection of the song's editor touches (`chainsInRanges` in selection.ts, as the Rack follows them). A strip not
// shown is not drawn and its part is not metered (`sightLabels` in songParts.ts). This is view state: it never goes
// into the song.

/** The strips Expand all and Collapse all act on, by name: the Master and the parts in sight. Hidden strips keep their fold. */
export function foldTargets(names: readonly string[], sight: readonly number[], master: string): string[] {
	return [master, ...sight.flatMap((chain) => (names[chain] === undefined ? [] : [names[chain]]))];
}

/** Expand all has nothing left to do: there are parts in sight and every one is unfolded. The Master does not count. */
export function allOpen(names: readonly string[], sight: readonly number[], unfolded: ReadonlySet<string>): boolean {
	return sight.length > 0 && sight.every((chain) => names[chain] !== undefined && unfolded.has(names[chain]));
}

/**
 * The parts in sight with every part that uses a slider mapped to a MIDI controller (`.knob(cc)`, as map mode writes
 * it), in the order of the song: a player turning a hardware knob sees its strip whatever the cursor is on, as the
 * Master. Indices of `chains`.
 */
export function withMapped(sight: readonly number[], sliders: readonly { knob?: number; chains: number[] }[], chainCount: number): number[] {
	const shown = new Set(sight);
	for (const slider of sliders) if (slider.knob !== undefined) for (const chain of slider.chains) shown.add(chain);
	return [...shown].filter((chain) => chain >= 0 && chain < chainCount).sort((a, b) => a - b);
}
