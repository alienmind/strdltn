// Render-ahead (experimental, `strdltn.experimental.renderAhead`): while nothing live is in use, the song's next stretch
// is rendered into buffers by an OfflineAudioContext on its own thread and the buffers play, so the machine needs
// enough CPU on average over the stretch, not at every render quantum (src/webview/renderAhead.ts). These are its
// rules, pure: when it may run, which parts stay real time on top of the buffers, and how far ahead it renders.
//
// The switch between the buffers and the real-time engine is a handover in time, not in sound: notes that start
// before the handover cycle come from one engine, notes from it on from the other, and both ring out and sum at
// superdough's output. So nothing is cut and no crossfade is needed.
import type { Quantize } from './quantize.ts';

/** After the last move of a knob, a slider, a fader or a mapped CC, the song stays real time this long. */
export const CONTROL_QUIET_MS = 4000;

/** Why the whole song must play in real time, from its code; undefined when nothing in it forces that. */
export function wholeSongLive(code: string): string | undefined {
	if (/\.midi\s*\(/.test(code)) return 'the song sends MIDI out (.midi)';
	if (/["'`](?:vibefm1|fm1):|\bfirmware\s*\(/.test(code)) return 'the song plays a firmware';
	if (/\bmidikeys\s*\(|\.midiin\s*\(/.test(code)) return 'a part plays a MIDI keyboard (midikeys, .midiin)';
	if (/\bmidin\s*\(/.test(code)) return 'the song reads MIDI CC (midin)';
	return undefined;
}

export interface RenderAheadInput {
	/** The experimental setting is on. */
	enabled: boolean;
	quantize: Quantize;
	/** `wholeSongLive` of the code that plays. */
	songLive: string | undefined;
	/** Record or Render records the output. */
	recording: boolean;
	/** `Date.now()` of the last move of a control, or undefined when none moved. */
	lastControlMs: number | undefined;
	nowMs: number;
}

export type RenderAheadVerdict = { mode: 'render'; reason: string } | { mode: 'live'; reason: string };

/** Whether the song may play from rendered buffers now, and why (the line in Output says it). */
export function renderAheadVerdict(input: RenderAheadInput): RenderAheadVerdict {
	if (!input.enabled) return { mode: 'live', reason: 'render-ahead is off' };
	if (input.quantize === 'none') return { mode: 'live', reason: 'quantization is None: every change is immediate' };
	if (input.songLive) return { mode: 'live', reason: input.songLive };
	if (input.recording) return { mode: 'live', reason: 'recording' };
	if (input.lastControlMs !== undefined && input.nowMs - input.lastControlMs < CONTROL_QUIET_MS) return { mode: 'live', reason: 'a control is moving' };
	return { mode: 'render', reason: `quantization ${input.quantize}, nothing live` };
}

/**
 * The next segment is rendered once what is rendered and not yet heard is shorter than one segment: while the segment
 * that plays is heard, the one after it is made. What is heard is then 1 to 2 segments behind what is rendered.
 */
export function segmentDue(renderedUntilS: number, heardS: number, segmentS: number): boolean {
	return renderedUntilS - heardS < segmentS;
}

/**
 * The cycle a switch to real time takes effect on: the end of what is rendered (its notes are in the buffers already)
 * or what the real-time scheduler already let pass, whichever is later.
 */
export function handoverCycle(renderedEnd: number, schedulerQueried: number): number {
	return Math.max(renderedEnd, schedulerQueried);
}

/** The largest jump between two neighbouring samples within `radius` of `at`, and the largest elsewhere: a click shows as the first far above the second. */
export function spliceJump(samples: Float32Array, at: number, radius = 64): { splice: number; elsewhere: number } {
	let splice = 0;
	let elsewhere = 0;
	for (let i = 1; i < samples.length; i++) {
		const jump = Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0));
		if (Math.abs(i - at) <= radius) splice = Math.max(splice, jump);
		else elsewhere = Math.max(elsewhere, jump);
	}
	return { splice, elsewhere };
}
