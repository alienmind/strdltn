// What New, Duplicate and the clip a hand launched mean for the code of a part: an empty clip, the same clip once more, and
// where in its string a launched clip is. The clip is one more name in the part's clips, as the Session writes it.
import { songBars, songSections } from '../arrangement.ts';
import type { ArrangementStyle } from '../arrangeCut.ts';
import { launchSpan } from '../clipLaunch.ts';
import { clipText } from '../clipEdit.ts';
import { keepScenes, parseArrangement } from '../controls.ts';
import { clipCycle, loopRuns, partForm, placeRuns } from '../partClips.ts';
import { partGesture } from '../partGesture.ts';
import type { PartEdit } from '../partMove.ts';
import { songParts } from '../songParts.ts';

/** The lengths of Fixed Length, in bars. */
export const CLIP_BARS = [1, 2, 4, 8];

/** A clip with nothing in it. The rows of drums have a length each, so theirs comes with the first hit. */
export const emptyClip = (kind: 'drums' | 'melody', bars: number): string => (kind === 'melody' && bars > 1 ? `<~!${bars}>` : '~');

/** The song with one more clip in the part of `column`, and the name of it. */
export function addedClip(song: string, column: number, clip: { text: string; code?: true }, style: ArrangementStyle): { refused: string } | (Extract<PartEdit, { code: string }> & { key?: string }) {
	const added = partGesture(song, column, { op: 'add', ...clip }, style, undefined, undefined, true);
	if ('refused' in added) return added;
	return { code: keepScenes(song, added.code), order: songParts(song).map((_, at) => at), ...(added.key ? { key: added.key } : {}) };
}

/** What clip `key` of part `chain` holds; of a part with no clips yet, its string. */
export function clipOfPart(song: string, chain: number, key: string | undefined): { text: string; code?: true } | { refused: string } {
	const form = partForm(song, chain);
	if (form.form === 'plain') return { text: form.literal.text };
	if (form.form === 'other') return { refused: form.reason };
	return clipText(song, form.clips.clips.find((clip) => clip.key === key)) ?? { refused: 'this clip is made by code: copy it in the code' };
}

/** The cycle of the string of clip `key` that plays when a launch of it from row `row` lands. */
export function launchedCycle(song: string, chain: number, key: string, row: number | undefined): number {
	const form = partForm(song, chain);
	if (form.form !== 'clips') return 0;
	const sections = songSections(parseArrangement(song).sections);
	const span = launchSpan(placeRuns(loopRuns(form.clips.runs, songBars(sections))), key, row === undefined ? undefined : sections[row]);
	return span ? clipCycle(form.clips, key, span.start) : 0;
}

/** Whether the song plays clip `key` by itself: a launch of one it does not play needs code of its own. */
export function playsInSong(song: string, chain: number, key: string): boolean {
	const form = partForm(song, chain);
	return form.form === 'clips' && form.clips.runs.some((run) => run.key === key);
}
