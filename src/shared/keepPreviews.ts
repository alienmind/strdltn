// What the clips show between an edit and the next sampling. The engine samples a song some time after its evaluation,
// and never while it is stopped, and it reports what it heard bar by bar. A clip at a new place would take what the old
// song had in those bars, often nothing. So each clip takes the picture it had where it was, until the engine reports.
import { type Clip, type Lane, laneKey } from './arrangement.ts';

/** The clip of the sampled song that `clip` was. Undefined for a new clip, which stays empty. */
function sourceOf(clip: Clip, before: readonly Clip[], now: readonly Clip[]): Clip | undefined {
	const stayed = (old: Clip) => now.some((c) => c.start === old.start && c.key === old.key);
	const same = before.filter((old) => old.key !== undefined && old.key === clip.key);
	return (
		same.find((old) => old.start === clip.start) ??
		same.find((old) => !stayed(old)) ??
		same[0] ??
		before.find((old) => old.start === clip.start && old.bars === clip.bars) ??
		// The first edit of a part gives its clips other names.
		before.find((old) => old.bars === clip.bars && !now.some((c) => c.key === old.key))
	);
}

/** The picture of `source` over the bars of `clip`: cut off when it is shorter, again from the start when it is longer. */
function pictureOf(clip: Clip, source: Clip): Clip {
	if (!(source.bars > 0) || !(clip.bars > 0)) return clip;
	const passes = Array.from({ length: Math.ceil(clip.bars / source.bars) }, (_, pass) => pass);
	const placed = (x: number, pass: number) => ((x + pass) * source.bars) / clip.bars;
	return {
		...clip,
		density: Array.from({ length: Math.ceil(clip.bars) }, (_, bar) => source.density[bar % source.density.length] ?? 0),
		notes: passes.flatMap((pass) => source.notes.map((note) => ({ ...note, x: placed(note.x, pass) }))).filter((note) => note.x < 1),
		ticks: passes.flatMap((pass) => source.ticks.map((x) => placed(x, pass))).filter((x) => x < 1),
		pitched: source.pitched,
	};
}

/** `lanes` of the text now, with the pictures of `sampled`, the lanes of the text that the engine sampled. */
export function keepPreviews(lanes: readonly Lane[], sampled: readonly Lane[]): Lane[] {
	return lanes.map((lane, index) => {
		// The voices of a stack that became parts have other names and the same places.
		const before = sampled.find((s) => laneKey(s.chain) === laneKey(lane.chain)) ?? (lanes.length === sampled.length ? sampled[index] : undefined);
		if (!before) return lane;
		const clips = lane.clips.map((clip) => {
			const source = sourceOf(clip, before.clips, lane.clips);
			return source ? pictureOf(clip, source) : { ...clip, density: clip.density.map(() => 0), notes: [], ticks: [], pitched: false };
		});
		const { low, high } = before;
		return { ...lane, clips, ...(low === undefined || high === undefined ? {} : { low, high }) };
	});
}
