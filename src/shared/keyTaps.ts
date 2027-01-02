// The keys of a melody part played by hand. They sound and are remembered; nothing is written until the hand asks for it with
// the red arrow. Then the last bars played become notes of the clip. The pads of a drum part do the same (padTaps.ts).
// Pure: the host (src/extension/clipHand.ts) keeps the keys and writes the edit.
import { quantizeTakes, KEY_VELOCITY } from './midiRecord.ts';
import { lastRun, type Tap, tappedBar } from './padTaps.ts';
import type { RollNote } from './pianoroll.ts';

export interface KeyTap extends Tap {
	pitch: number;
	/** 1 to 127. Missing: a key with no touch. */
	velocity?: number;
	/** The song's cycle when the key was let go, while the song plays. */
	offCycle?: number;
}

export interface PlayedClip {
	/** The song's cycle of the first one shown, and how many are. */
	from: number;
	cycles: number;
	/** Steps a cycle. */
	snap: number;
	cps: number;
}

const EPS = 1e-9;

/** The keys after one is let go: its last press that is still held ends. */
export function released(taps: readonly KeyTap[], pitch: number, off: number, offCycle?: number): KeyTap[] {
	const last = taps.findLastIndex((tap) => tap.pitch === pitch && tap.off === undefined);
	return taps.map((tap, i) => (i === last ? { ...tap, off, ...(offCycle === undefined ? {} : { offCycle }) } : tap));
}

/**
 * The last bars played, as many as the clip shows, as its notes. With the song playing each is where it was heard; with the
 * song stopped the first key is the first step, and a bar is as long as the hand's (`tappedBar`).
 */
export function playedNotes(taps: readonly KeyTap[], clip: PlayedClip): RollNote[] {
	const run = lastRun(taps);
	const first = run[0];
	if (!first) return [];
	const { cycles, snap } = clip;
	const over = first.cycle !== undefined;
	const bar = over ? 1000 / clip.cps : tappedBar(run, 1000 / clip.cps, snap);
	const takes = run.map(({ pitch, at, cycle, off, offCycle, velocity = KEY_VELOCITY }) => {
		const on = cycle ?? (at - first.at) / bar;
		// A key still held, or one held over a stop of the song, has its length from the clock.
		const end = offCycle !== undefined && offCycle > on ? offCycle : on + (off === undefined ? 1 / snap : (off - at) / bar);
		return { on, off: end, pitch, velocity };
	});
	const last = takes.at(-1)?.on ?? 0;
	return quantizeTakes(takes.filter(({ on }) => on > last - cycles + EPS), { from: over ? clip.from : 0, cycles, snap, start: -Infinity, end: Infinity });
}
