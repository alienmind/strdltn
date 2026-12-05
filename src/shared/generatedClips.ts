// The clips of a generated part: a part whose notes are made by code (`n(irand(2).seg(16))`), not written in clip form
// or as one string. Its clips are read-only. Where it plays comes from the engine's sampling when there is one; before
// that, from the automation curve on its `.mask(...)`, the way such a part is brought in and out of the song, or else
// the whole song. See "Clips of a part" in doc/ARCHITECTURE.md.
import type { Clip } from './arrangement.ts';
import { readAutoMarks, type Segment } from './autoCode.ts';
import type { ArrangementSection } from './controls.ts';

/** A stretch of whole bars. */
export interface BarSpan {
	start: number;
	bars: number;
}

/**
 * The bars where a mask curve lets the part through: every segment whose value rises above 0 anywhere, merged with its
 * neighbours, widened to whole bars and cut at `total`. A ramp from 0 counts from its start, as a part fading in is
 * already in its clip.
 */
export function curveSpans(segments: readonly Segment[], total: number): BarSpan[] {
	const spans: BarSpan[] = [];
	let at = 0;
	for (const segment of segments) {
		const from = at;
		at += segment.cycles;
		if (Math.max(segment.from, segment.to) <= 0 || from >= total) continue;
		const start = Math.floor(from);
		const end = Math.min(total, Math.ceil(at));
		const last = spans.at(-1);
		if (last && start <= last.start + last.bars) last.bars = Math.max(last.bars, end - last.start);
		else if (end > start) spans.push({ start, bars: end - start });
	}
	return spans;
}

/** The spans of part `chain`'s `.mask(...)` automation curve when it plays, or undefined when the part has none. */
export function maskSpans(code: string, chain: number, total: number): BarSpan[] | undefined {
	const mark = readAutoMarks(code).find((m) => m.chain === chain && m.call === 'mask' && m.on);
	return mark && curveSpans(mark.segments, total);
}

/** Read-only clips over `spans`, with no preview: what the code says before the engine has sampled the part. */
export function spanClips(spans: readonly BarSpan[], sections: readonly ArrangementSection[]): Clip[] {
	return spans.map(({ start, bars }) => ({
		section: Math.max(0, sections.findIndex((s) => start >= s.start && start < s.start + s.cycles)),
		start,
		bars,
		density: [],
		notes: [],
		ticks: [],
		pitched: false,
	}));
}

/** The clips of generated part `chain` before any sampling: the runs of its mask curve, else one over the song. */
export function generatedClips(code: string, chain: number, sections: readonly ArrangementSection[], total: number): Clip[] {
	if (total <= 0) return [];
	return spanClips(maskSpans(code, chain, total) ?? [{ start: 0, bars: total }], sections);
}
