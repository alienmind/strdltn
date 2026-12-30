// What a selection in a part lane of the Arrangement holds: the clips under a span of bars, and what the keys do with them.
import type { Clip } from './arrangement.ts';

export interface BarSpan {
	start: number;
	bars: number;
}

/** The clips that play in `span`, also in a part of it. */
export function clipsIn(clips: readonly Clip[], { start, bars }: BarSpan): Clip[] {
	return clips.filter((clip) => clip.start < start + bars && clip.start + clip.bars > start);
}

/** From the first bar of the clips under `span` to their last. */
export function wholeClips(clips: readonly Clip[], span: BarSpan): BarSpan | undefined {
	const inside = clipsIn(clips, span);
	const [first] = inside;
	const last = inside.at(-1);
	return first && last && { start: first.start, bars: last.start + last.bars - first.start };
}

/** Where a split cuts: the ends of a span, or the cursor; only inside a clip. The last first, so the earlier bars stay where they are. */
export function splitsAt(clips: readonly Clip[], cursor: number | undefined, span?: BarSpan): number[] {
	const inside = (at: number) => clips.some((clip) => at > clip.start && at < clip.start + clip.bars);
	const ends = span ? [span.start + span.bars, span.start].filter(inside) : [];
	return ends.length || cursor === undefined ? ends : [cursor].filter(inside);
}
