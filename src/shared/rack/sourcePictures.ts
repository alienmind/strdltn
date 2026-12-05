// What the Rack draws for the sound at its source and where it sits: FM (one carrier cycle bent by its modulator), the
// unison voices of a supersaw fanned in pitch and stereo, the pitch envelope in semitones, the pan of the part, and the
// orbit it plays on. The numbers are superdough 1.3.0's (synth.mjs, helpers.mjs `getPitchEnvelope`); the page draws
// them (src/devices/components/fmi.ts, detune.ts, penv.ts, pan.ts, orbit.ts).
//
// To change the behavior, add a case to sourcePictures.test.ts first.
import { type Adsr, adsrOf } from '../envelope.ts';
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

/** A card's number by its call, whichever way the card names its knob (`pan`, or `pan#0` of a generic card). */
const valueOf = (card: RackCard, name: string): number | undefined => playedValue(card, name) ?? playedValue(card, `${name}#0`);

export interface FmSettings {
	/** The modulation index (`fmi`): how far the modulator bends the carrier. 0 is a plain wave. */
	index: number;
	/** The modulator's frequency over the carrier's (`fmh`), superdough's default 1. */
	ratio: number;
}

export function fmSettings(card: RackCard): FmSettings {
	return { index: valueOf(card, 'fmi') ?? 0, ratio: valueOf(card, 'fmh') ?? 1 };
}

/**
 * One cycle of the carrier, `points` samples: a sine whose phase the modulator moves by `index` (phase modulation, as
 * superdough's FM is a modulator into the carrier's frequency; the picture shows the shape, not the exact level).
 */
export function fmWave({ index, ratio }: FmSettings, points: number): number[] {
	return Array.from({ length: points }, (_, i) => {
		const t = i / Math.max(1, points - 1);
		return Math.sin(2 * Math.PI * t + index * Math.sin(2 * Math.PI * ratio * t));
	});
}

/** One unison voice: its pitch off the note in semitones, and its place from left (-1) to right (1). */
export interface Voice {
	pitch: number;
	pan: number;
}

/**
 * The voices of a supersaw: `unison` of them (superdough's default 5, 1 to 100), spread evenly over `detune` semitones
 * (default 0.18) and, with more than one voice, over the stereo width `spread` (default 0.6).
 */
export function unisonVoices(card: RackCard): Voice[] {
	const count = Math.min(100, Math.max(1, Math.round(valueOf(card, 'unison') ?? 5)));
	const detune = valueOf(card, 'detune') ?? 0.18;
	const width = count > 1 ? Math.min(1, Math.max(0, valueOf(card, 'spread') ?? 0.6)) : 0;
	return Array.from({ length: count }, (_, i) => {
		const place = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
		return { pitch: (place * detune) / 2, pan: place * width };
	});
}

export interface PitchEnvelope {
	/** The envelope's stages as superdough plays them, its levels 0 to 1. */
	adsr: Adsr;
	/** Semitones from level 0 to level 1 (`penv`, default 1). Negative bends down. */
	semitones: number;
	/** The level that is the note's own pitch (`panchor`, default the sustain). */
	anchor: number;
}

/** The pitch envelope: superdough's defaults 0.2, 0.001, 1, 0.001 for what the code does not write. */
export function pitchEnvelope(card: RackCard): PitchEnvelope {
	const adsr = adsrOf({ attack: valueOf(card, 'pattack'), decay: valueOf(card, 'pdecay'), sustain: valueOf(card, 'psustain'), release: valueOf(card, 'prelease') }, { attack: 0.2, decay: 0.001, sustain: 1, release: 0.001 });
	return { adsr, semitones: valueOf(card, 'penv') ?? 1, anchor: valueOf(card, 'panchor') ?? adsr.sustain };
}

/** The pitch at an envelope level, in semitones off the note: 0 at the anchor. */
export function pitchAt(envelope: PitchEnvelope, level: number): number {
	return envelope.semitones * (level - envelope.anchor);
}

/** The pan of the part from left (0) to right (1), superdough's default the middle. */
export function panOf(card: RackCard): number {
	return Math.min(1, Math.max(0, valueOf(card, 'pan') ?? 0.5));
}
