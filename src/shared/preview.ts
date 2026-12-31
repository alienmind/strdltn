// What the Browser plays for a preview when no song is playing, and the timing rules shared with the song's engine.
// Any preview is time-limited (one cycle of the active song, or one cycle at 120 BPM when no song plays), fades out
// smoothly, and disposes its nodes so nothing keeps sounding. See "Previews without a song" in doc/ARCHITECTURE.md.
import { must } from './must.ts';
import type { SoundInfo } from './protocol.ts';

/** Standard tempo when no song sets one (120 BPM, 4 beats/cycle -> 2.0 s per loop). */
export const DEFAULT_PREVIEW_BPM = 120;
/** Smooth fade-out after the preview loop ends, in seconds. */
export const PREVIEW_FADE = 0.5;
/** The setting `strdltn.browser.previewLevel` when nobody changed it: under the song, not over it. */
export const DEFAULT_PREVIEW_LEVEL = 0.5;
/** Bounds on one preview loop so extreme tempos stay practical. */
const MIN_CYCLE_SECONDS = 0.5;
const MAX_CYCLE_SECONDS = 4;

/** The level of a preview, 0 to 1, from a setting or a message. */
export function previewLevel(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : DEFAULT_PREVIEW_LEVEL;
}

export type PreviewPlan =
	/** A sample file: drum machines, the project's samples, packs. `loop` for a one-cycle wavetable. */
	| { kind: 'sample'; url: string; loop?: boolean; duration?: number; begin?: number; end?: number }
	/** One of the plain waveforms of superdough. */
	| { kind: 'oscillator'; wave: OscillatorType; duration?: number }
	| { kind: 'noise'; color: 'white' | 'pink' | 'brown'; duration?: number }
	/** Any other Strudel synth or soundfont played through superdough in the Browser (supersaw, gm_*, zzfx...). */
	| { kind: 'superdough'; name: string; index: number; pitched: boolean; duration?: number }
	/** A VIBE FM firmware (.wasm or .zip) run in a temporary AudioWorklet in the Browser and disposed after. */
	| { kind: 'firmware'; id: string; url: string; workletUrl: string; bpm: number; duration?: number }
	/** A real FM-1 hardware firmware (.fwsc) emulated in a temporary fm1-emu AudioWorklet and disposed after. */
	| { kind: 'fm1'; id: string; url: string; emuUrl: string; workletUrl: string; bpm: number; duration?: number };

/** Length of one preview loop (1 cycle), clamped to [0.5, 4] s. Defaults to 120 BPM (2.0 s). */
export function previewCycleSeconds(tempo?: { bpm?: number; cps?: number }): number {
	const raw =
		tempo?.cps && tempo.cps > 0
			? 1 / tempo.cps
			: tempo?.bpm && tempo.bpm > 0
				? 240 / tempo.bpm
				: 240 / DEFAULT_PREVIEW_BPM;
	return Math.max(MIN_CYCLE_SECONDS, Math.min(MAX_CYCLE_SECONDS, raw));
}

/** The variation a sound plays when none is picked: its first, or the first that is not a file of silence, as a pack puts one at 0 for its rests. */
export function firstVariation(urls: readonly string[] | undefined): number {
	const first = urls?.findIndex((url) => !/silen(?:ce|t)/i.test(url.slice(url.lastIndexOf('/') + 1))) ?? 0;
	return Math.max(0, first);
}

/** superdough's names of the plain waveforms, as Web Audio calls them. */
const WAVES: Record<string, OscillatorType> = {
	sine: 'sine',
	sin: 'sine',
	square: 'square',
	sqr: 'square',
	sawtooth: 'sawtooth',
	saw: 'sawtooth',
	triangle: 'triangle',
	tri: 'triangle',
};
const NOISES = new Set(['white', 'pink', 'brown']);

/**
 * How to play a sound directly in the Browser when no song is playing. Samples, wavetables, plain waves and noise
 * use plain Web Audio; every other Strudel synth and soundfont uses a lazily initialized superdough preview context.
 * Firmwares are planned separately from their `.wasm` / `.zip` file.
 */
export function previewPlan(sound: SoundInfo | undefined, index: number): PreviewPlan | undefined {
	if (!sound) return undefined;
	if (sound.type === 'synth') {
		const wave = WAVES[sound.name];
		if (wave) return { kind: 'oscillator', wave };
		if (NOISES.has(sound.name)) return { kind: 'noise', color: sound.name as 'white' | 'pink' | 'brown' };
		return { kind: 'superdough', name: sound.name, index, pitched: true };
	}
	if ((sound.type === 'sample' || sound.type === 'wavetable') && sound.urls?.length) {
		// The same wrap as superdough's getSoundIndex: n past the end starts again.
		const i = ((index % sound.urls.length) + sound.urls.length) % sound.urls.length;
		return { kind: 'sample', url: must(sound.urls[i], 'a sample address'), ...(sound.type === 'wavetable' ? { loop: true } : {}) };
	}
	if (sound.type === 'soundfont') return { kind: 'superdough', name: sound.name, index, pitched: true };
	if (sound.type === 'sample') return { kind: 'superdough', name: sound.name, index, pitched: false };
	return undefined;
}

/**
 * The share of a slice of `sliceSeconds` that a preview of `playSeconds` plays. The waveform's
 * playhead runs over that share: over the whole slice it ran too fast on long samples.
 */
export function playedShareOf(sliceSeconds: number, playSeconds: number): number {
	if (!(sliceSeconds > 0) || !(playSeconds > 0)) return 1;
	return Math.min(1, playSeconds / sliceSeconds);
}

/** The fields of upstream's Cyclist (cyclist.mjs, @strudel/core 1.2.6) that place a cycle in audio time. */
export interface PreviewClock {
	cps: number;
	latency: number;
	num_cycles_at_cps_change: number;
	seconds_at_cps_change: number;
}

/**
 * When a preview starts while the song plays: on the next beat that is still at least 50 ms away (a sound could not
 * start sooner), four beats to a cycle. The scheduler's `latency` is in the formula: the song is heard that much after
 * the scheduler's own `now()`. `at` is in the audio time of `currentTime`; `beat` counts from 1.
 */
export function previewBeat(clock: PreviewClock, currentTime: number): { at: number; beat: number } {
	const beats = 4;
	const timeOf = (c: number) => (c - clock.num_cycles_at_cps_change) / clock.cps + clock.seconds_at_cps_change + clock.latency;
	const heard = (currentTime - clock.latency - clock.seconds_at_cps_change) * clock.cps + clock.num_cycles_at_cps_change;
	let next = Math.ceil(heard * beats) / beats;
	while (timeOf(next) < currentTime + 0.05) next += 1 / beats;
	return { at: timeOf(next), beat: (Math.round(next * beats) % beats) + 1 };
}
