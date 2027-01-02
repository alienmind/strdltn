// `+ Part` of the Session (src/arrangement/grid.ts): a new part with no clips yet, as a column whose cells wait for them.
import { songBars, songSections } from './arrangement.ts';
import { readChains } from './chains.ts';
import { keepScenes, parseArrangement } from './controls.ts';
import { writeRuns } from './partClips.ts';
import { type PartEdit, pastePart } from './partMove.ts';
import { songParts } from './songParts.ts';

export type PartKind = 'drums' | 'melody';

/** The melody plays an oscillator of the engine, so it needs no sample pack. */
const CODE: Record<PartKind, (clips: string) => string> = {
	drums: (clips) => `$drums: s(${clips})`,
	melody: (clips) => `$melody: note(${clips}).s("triangle")`,
};

/**
 * The song with an empty part behind the others, silent over the whole song. It is in clip form from the start: a part of
 * one empty string would have nothing to put a clip in.
 */
export const addEmptyPart = (song: string, kind: PartKind): PartEdit => addSilentPart(song, `$${kind}`, CODE[kind]);

/** The same for a part of any label: `write` gives its statement around the clips. */
export function addSilentPart(song: string, label: string, write: (clips: string) => string): PartEdit {
	const model = readChains(song);
	if ('error' in model) return { refused: 'the code does not parse right now' };
	// A song without labels plays its last expression, and only the labelled ones once there is a label.
	const bare = model.chains.find((chain) => chain.bare);
	const code = bare ? `${song.slice(0, bare.from)}$: ${song.slice(bare.from)}` : song;
	const bars = songBars(songSections(parseArrangement(song).sections));
	const text = write(`"${writeRuns([{ bars }])}".pickRestart({})`);
	const result = pastePart(code, { label, text, needs: [] }, songParts(code).length);
	return 'refused' in result ? result : { ...result, code: keepScenes(song, result.code) };
}
