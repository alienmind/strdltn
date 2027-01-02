// A take of an input cut to the bars it was played over. Whoever plays along plays to what the speakers give, which is
// later than the song's clock, and the input brings the sound later again: both delays together are taken off.

/** Sound as an input gave it. `start` is the time of its first frame on the clock of the audio context. */
export interface InputSound {
	rate: number;
	start: number;
	left: Float32Array;
	right: Float32Array;
}

export interface TakeSpan {
	/** When the first bar starts on the clock of the audio context: the time its notes are scheduled at. */
	start: number;
	bars: number;
	cps: number;
	/** Seconds from a sound being scheduled to the same sound being back from the input. */
	delay: number;
}

/** A longer take ends by itself: three minutes of 48 kHz are 69 MB in memory and 35 MB as a file. */
export const MAX_TAKE_SECONDS = 180;

/** Both ends of a take come and go over this long, so that a loop does not click where it starts again. */
const FADE_SECONDS = 0.003;

/** Seconds of a delay as the browser reports its parts. A part it does not know counts as none. */
export const reportedDelay = (...parts: (number | undefined)[]): number =>
	parts.reduce<number>((sum, part) => sum + (part !== undefined && Number.isFinite(part) && part > 0 ? part : 0), 0);

/** When the sound of the last bar is in, on the clock of the audio context: a recording goes on until then. */
export const takeEnd = ({ start, bars, cps, delay }: TakeSpan): number => start + bars / cps + delay;

/**
 * The bars of a take with no length set, ended by hand `cycles` after its first bar line. It goes on to the next bar
 * line; a hand up to half a beat late still means the one that has passed.
 */
export const barsOfTake = (cycles: number): number => Math.max(1, Math.ceil(cycles - 1 / 8));

/** One channel from frame `from` for `frames` frames, silent where nothing was recorded, faded at both ends. */
function cutChannel(heard: Float32Array, from: number, frames: number, fade: number): Float32Array {
	const out = new Float32Array(frames);
	const first = Math.max(0, from);
	const last = Math.min(heard.length, from + frames);
	if (last > first) out.set(heard.subarray(first, last), first - from);
	for (let i = 0; i < Math.min(fade, frames); i++) {
		out[i] = (out[i] ?? 0) * (i / fade);
		out[frames - 1 - i] = (out[frames - 1 - i] ?? 0) * (i / fade);
	}
	return out;
}

/** The take as long as its bars to the frame, its first bar line at the first frame. */
export function cutTake(sound: InputSound, { start, bars, cps, delay }: TakeSpan): { left: Float32Array; right: Float32Array } {
	const frames = Math.round((bars / cps) * sound.rate);
	const from = Math.round((start + delay - sound.start) * sound.rate);
	const fade = Math.round(FADE_SECONDS * sound.rate);
	return { left: cutChannel(sound.left, from, frames, fade), right: cutChannel(sound.right, from, frames, fade) };
}
