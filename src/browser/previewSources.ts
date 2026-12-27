// The sources of the Browser's plain Web Audio previews: a sample (its trimmed slice, or one cycle of a wavetable
// looped at A3), a plain wave, or noise; and how long each plays and fades.
import { PREVIEW_FADE, type PreviewPlan, playedShareOf } from '../shared/preview.ts';

/** A sample's slice as it plays: where it starts in the file, for how long, and the share of the trim the preview reaches. */
export interface SampleSlice {
	url: string;
	offset?: number;
	rangeDuration?: number;
	begin: number;
	end: number;
	playedShare: number;
	loop: boolean;
}

export interface PlainSource {
	source: AudioScheduledSourceNode;
	/** Seconds at full level, then the fade. */
	length: number;
	fade: number;
	/** The level of the gain: samples full, waves and noise quieter. */
	level: number;
	sample?: SampleSlice;
}

type PlainPlan = Extract<PreviewPlan, { kind: 'sample' | 'oscillator' | 'noise' }>;

/** Noise buffer of `seconds` length. Pink and brown by the usual simple filters. */
function noise(context: AudioContext, color: 'white' | 'pink' | 'brown', seconds: number): AudioBuffer {
	const buffer = context.createBuffer(1, Math.max(1, Math.ceil(context.sampleRate * seconds)), context.sampleRate);
	const data = buffer.getChannelData(0);
	let last = 0;
	let b0 = 0;
	let b1 = 0;
	let b2 = 0;
	for (let i = 0; i < data.length; i++) {
		const white = Math.random() * 2 - 1;
		if (color === 'white') data[i] = white;
		else if (color === 'brown') {
			last = (last + 0.02 * white) / 1.02;
			data[i] = last * 3.5;
		} else {
			b0 = 0.99765 * b0 + white * 0.099046;
			b1 = 0.963 * b1 + white * 0.2965164;
			b2 = 0.57 * b2 + white * 1.0526913;
			data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
		}
	}
	return buffer;
}

/** A decoded sample as a preview: looped at A3 for a wavetable, else its trimmed slice, shortened to the preview. */
export function sampleSource(ctx: AudioContext, plan: Extract<PreviewPlan, { kind: 'sample' }>, decoded: AudioBuffer, duration: number): PlainSource {
	const node = ctx.createBufferSource();
	node.buffer = decoded;
	const begin = Math.max(0, Math.min(0.98, plan.begin ?? 0));
	const end = Math.max(begin + 0.02, Math.min(1, plan.end ?? 1));
	if (plan.loop) {
		// One cycle of a wavetable, looped at A3 for one preview loop, then faded out.
		node.loop = true;
		node.playbackRate.value = 220 * decoded.duration;
		return { source: node, length: duration, fade: PREVIEW_FADE, level: 1, sample: { url: plan.url, begin, end, playedShare: 1, loop: true } };
	}
	const sliceLen = Math.max(0.02, (end - begin) * decoded.duration);
	const short = sliceLen <= duration;
	const length = short ? sliceLen : duration;
	const fade = short ? Math.min(0.05, length * 0.2) : PREVIEW_FADE;
	const sample = { url: plan.url, offset: begin * decoded.duration, rangeDuration: Math.min(sliceLen, length + fade), begin, end, playedShare: playedShareOf(sliceLen, length), loop: false };
	return { source: node, length, fade, level: 1, sample };
}

/** A plain wave at 220 Hz or noise, a quarter of full level. */
export function synthSource(ctx: AudioContext, plan: Exclude<PlainPlan, { kind: 'sample' }>, duration: number): PlainSource {
	if (plan.kind === 'oscillator') {
		const node = ctx.createOscillator();
		node.type = plan.wave;
		node.frequency.value = 220;
		return { source: node, length: duration, fade: PREVIEW_FADE, level: 0.25 };
	}
	const node = ctx.createBufferSource();
	node.buffer = noise(ctx, plan.color, duration + PREVIEW_FADE);
	return { source: node, length: duration, fade: PREVIEW_FADE, level: 0.25 };
}
