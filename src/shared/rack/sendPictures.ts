// What the Rack draws for the orbit's sends: the echoes of the Delay as taps that fade, and the tail of the Reverb as
// it rises over its fade-in and dies away over its size. The page draws them (src/devices/components/delay.ts, room.ts).
// The numbers are superdough 1.3.0's, read in superdough.mjs, reverb.mjs and reverbGen.mjs.
//
// To change the behavior, add a case to sendPictures.test.ts first.
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

/** superdough 1.3.0's defaults: `delayfeedback` 0.5, `delaysync` 3/16 of a cycle; a reverb of 2 s fading in over 0.1 s. */
const DELAY_FEEDBACK = 0.5;
const DELAY_SYNC = 3 / 16;
const ROOM_SIZE = 2;
const ROOM_FADE = 0.1;

/** The time between echoes, in the unit the code gives it: seconds (`delaytime`), else cycles (`delaysync`). */
export interface DelaySettings {
	mix: number;
	feedback: number;
	time: number;
	unit: 'seconds' | 'cycles';
}

export function delaySettings(card: RackCard): DelaySettings {
	const seconds = playedValue(card, 'delaytime');
	const feedback = Math.min(0.98, Math.max(0, playedValue(card, 'delayfeedback') ?? DELAY_FEEDBACK));
	const mix = playedValue(card, 'delay') ?? 0;
	// @credits Strudel (superdough 1.3.0): `delaytime ?? cycleToSeconds(delaysync, cps)`, feedback clamped to 0.98.
	if (seconds !== undefined) return { mix, feedback, time: seconds, unit: 'seconds' };
	return { mix, feedback, time: playedValue(card, 'delaysync') ?? DELAY_SYNC, unit: 'cycles' };
}

/** The time between echoes in cycles of a song at `cps`: `delaytime` is in seconds. */
export function delayCycles(settings: DelaySettings, cps: number): number {
	return settings.unit === 'cycles' ? settings.time : settings.time * cps;
}

/**
 * The level of the sound and of each echo, one per `time` from the hit on: the dry hit at full level, then the first
 * echo at the delay's mix, each next one `feedback` times the last. `count` cells in all.
 */
export function delayTaps(settings: DelaySettings, count: number): number[] {
	return Array.from({ length: count }, (_, i) => (i === 0 ? 1 : settings.mix * settings.feedback ** (i - 1)));
}

export interface RoomSettings {
	mix: number;
	/** Seconds to fall 60 dB. */
	size: number;
	/** Seconds of the fade in. */
	fade: number;
}

export function roomSettings(card: RackCard): RoomSettings {
	return { mix: playedValue(card, 'room') ?? 0, size: Math.max(0.01, playedValue(card, 'size') ?? ROOM_SIZE), fade: Math.max(0, playedValue(card, 'roomfade') ?? ROOM_FADE) };
}

/** A level as a height from 0 (60 dB down or less) to 1 (full): the tail of a reverb falls as a straight line on it. */
export function decibelHeight(level: number, floor = 60): number {
	if (!(level > 0)) return 0;
	return Math.max(0, 1 + (20 * Math.log10(level)) / floor);
}

/**
 * The reverb's tail over `seconds`, at `points` times: its level rises over the fade-in, falls 60 dB by `size` and stops
 * at 1.5 times `size`, scaled by the mix.
 * @credits Strudel (superdough 1.3.0, reverbGen.mjs): `decayBase = (1/1000)^(1/decayFrames)`, total time `decayTime * 1.5`.
 */
export function reverbTail(settings: RoomSettings, seconds: number, points: number): number[] {
	const n = Math.max(2, points);
	return Array.from({ length: n }, (_, i) => {
		const t = (i / (n - 1)) * seconds;
		if (t > settings.size * 1.5) return 0;
		const rise = settings.fade > 0 ? Math.min(1, t / settings.fade) : 1;
		return settings.mix * rise * 1000 ** (-t / settings.size);
	});
}
