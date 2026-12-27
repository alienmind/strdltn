// How long the video of a one-take recording is, for the composition (src/Root.tsx) and for the renderer of long takes.

/** The second of the scene where second `t` of its voice is heard, by the stretches of its voice (cues.cjs). */
export function heard(t, speech) {
	const stretch = speech.findLast((s) => s.from <= t) ?? speech[0];
	return stretch.at + t - stretch.from;
}

/** The second of the take where the last word is said; 0 without a voice whose words are timed. */
export function voiceEnd(manifest, words) {
	const ends = Object.entries(manifest).flatMap(([id, scene]) => {
		const last = words[id]?.sentences.at(-1);
		return last && scene.speech ? [scene.start + heard(last.end, scene.speech)] : [];
	});
	return Math.max(0, ...ends);
}

/** Seconds between the last word and the end card. */
export const AIR = 0.6;

/**
 * Frames of the video. It ends with the take's sound, as the picture runs on while that is saved, but never before the
 * last word and an end card after it: a long take's sound can be a second or two shorter than its clock.
 */
export function takeFrames(manifest, words, { fps, endSeconds }) {
	const { frames, audio } = manifest.take;
	const sound = Math.max(...audio.map((a) => (a.seconds ? a.offset + a.seconds : Infinity)));
	const spoken = voiceEnd(manifest, words);
	return Math.min(frames.length, Math.ceil(Math.max(sound, spoken ? spoken + AIR + endSeconds : 0) * fps));
}
