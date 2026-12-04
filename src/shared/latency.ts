// The output buffer of a page's AudioContext (`strdltn.engine.latency`). superdough makes its context with
// `new AudioContext()`, which is `latencyHint: 'interactive'`: Chromium's smallest buffer, which breaks up first when
// the renderer is late. A larger hint gives the audio thread more time per buffer, and every sound comes later by the
// extra buffer, which a MIDI keyboard played into a part feels. The engine makes the context itself with the hint and
// hands it to superdough (src/webview/audioOutput.ts).
//
// To change the behavior, add a case to latency.test.ts first.

export const LATENCY_SETTING = 'strdltn.engine.latency';

/** The hints of the Web Audio API. */
export const LATENCY_NAMES = ['interactive', 'balanced', 'playback'] as const;
export type LatencyName = (typeof LATENCY_NAMES)[number];

/** A named hint, or a buffer in seconds. */
export type LatencyHint = LatencyName | number;

/** A buffer in seconds is kept within these: below 1 ms means nothing, above 1 s nobody could play along. */
export const MIN_SECONDS = 0.001;
export const MAX_SECONDS = 1;

/**
 * `interactive` is what superdough makes by itself, so a user who does not touch the setting hears what strudel.cc
 * gives. On Windows no hint lowered the underruns of a starved audio thread (doc/ARCHITECTURE.md "Output buffer").
 */
export const DEFAULT_LATENCY: LatencyHint = 'interactive';

/** The hint for a value of the setting (or of a page's address): a name, or seconds as a number or a numeric text. */
export function latencyOf(value: unknown): LatencyHint {
	if (typeof value === 'string' && (LATENCY_NAMES as readonly string[]).includes(value)) return value as LatencyName;
	const seconds = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
	return Number.isFinite(seconds) ? Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, seconds)) : DEFAULT_LATENCY;
}

/** The hint as a page's address carries it: `playback`, or `0.05`. */
export function latencyParam(hint: LatencyHint): string {
	return String(hint);
}

/** The hint for a person: `playback`, or `0.05 s`. */
export function latencyLabel(hint: LatencyHint): string {
	return typeof hint === 'number' ? `${hint} s` : hint;
}
