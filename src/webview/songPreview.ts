// A sound of the Browser played once while a song plays, the way the sounds tab of strudel.cc does: on the next beat,
// one cycle long, so a synth or a sample can be tried against the music, as the preview of Live does with "Raw" off.
// The same code runs where the song sounds: the song's webview, or the engine page (src/engine/).
import * as strudelWebaudio from '@strudel/webaudio';
import { PREVIEW_FADE, type PreviewClock, previewBeat, previewCycleSeconds } from '../shared/preview';

export interface PreviewScheduler extends PreviewClock {
	started?: boolean;
}

/** The firmware players of the page, where it has them (src/webview/vibe/, fm1/). */
export interface PreviewFirmware {
	vibe(index: number, at: number, duration: number, fade: number, level: number): Promise<void>;
	fm1(index: number, at: number, duration: number, fade: number, level: number): Promise<void>;
	/** Stops the preview of the other kind, so two never overlap. */
	stop(kind: 'vibe' | 'fm1' | 'all'): void;
}

export interface PreviewDeps {
	scheduler(): PreviewScheduler | undefined;
	log(message: string): void;
	firmware?: PreviewFirmware;
}

export async function playPreview(name: string, index: number, level: number, deps: PreviewDeps): Promise<void> {
	const data = (strudelWebaudio.soundMap.get() as Record<string, { data?: { type?: string; samples?: unknown } }>)[name]?.data ?? {};
	// Synths, soundfonts and pitched sample maps need a note to make a sound.
	const pitched = data.type !== 'sample' || !Array.isArray(data.samples);
	const context: AudioContext = strudelWebaudio.getAudioContext();
	const scheduler = deps.scheduler();
	let at = context.currentTime + 0.05;
	let duration = previewCycleSeconds({ cps: scheduler?.cps });
	let synced = '';
	if (scheduler?.started && scheduler.cps > 0) {
		// The Cyclist's note times are audio times, also with the engine page's lead on its clock.
		const next = previewBeat(scheduler, context.currentTime);
		at = next.at;
		synced = ` on beat ${next.beat}`;
	}
	const firmware = deps.firmware;
	if (firmware && (name === 'vibefm1' || name === 'fm1')) {
		const vibe = name === 'vibefm1';
		firmware.stop(vibe ? 'fm1' : 'vibe');
		await (vibe ? firmware.vibe : firmware.fm1)(index, at, duration, PREVIEW_FADE, level);
	} else {
		firmware?.stop('all');
		const value = { s: name, n: index, orbit: 99, clip: 1, postgain: level, release: PREVIEW_FADE, ...(pitched ? { note: 'a3' } : {}) };
		await strudelWebaudio.superdough(value, at, duration);
	}
	deps.log(`preview: ${name}:${index}${synced}`);
}
