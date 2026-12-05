// What the page reports about itself: its errors as they happen, and its browser and audio when the host asks for
// `strdltn: Diagnostics`. Both go through the page's log, which the host writes to the strdltn output channel.
import * as strudelWebaudio from '@strudel/webaudio';
import { pageLines } from '../shared/diagnostics';
import type { ToWebview } from '../shared/protocol';
import { output } from './editorSettings';

type Log = (level: 'info' | 'warn' | 'error', message: string) => void;

/** Sends uncaught errors and upstream's own log events to the host. */
export function captureErrors(log: Log): void {
	window.addEventListener('error', (event) => log('error', `${event.message} (${event.filename}:${event.lineno})`));
	window.addEventListener('unhandledrejection', (event) => log('error', `unhandled rejection: ${event.reason?.message ?? event.reason}`));
	// Upstream reports everything (sample loading, eval errors) through this event.
	document.addEventListener('strudel.log', (event) => {
		const { message, type } = (event as CustomEvent).detail ?? {};
		log(type === 'error' ? 'error' : type === 'warning' ? 'warn' : 'info', String(message));
	});
}

/** Answers a `diagnose` from the host with the page's lines. False when the message is something else. */
export function diagnoseMessage(message: ToWebview, log: Log): boolean {
	if (message.type !== 'diagnose') return false;
	const context: AudioContext = strudelWebaudio.getAudioContext();
	// userActivation is missing in older Chromium; unknown is a fact worth reporting too.
	const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
	// Chromium only; counted since the context was made, and currentTime stops while it is suspended, so the two give a rate.
	const stats = (context as AudioContext & { playbackStats?: { underrunEvents?: number } }).playbackStats;
	const lines = pageLines({
		userAgent: navigator.userAgent,
		audio: context.state,
		sampleRate: context.sampleRate,
		baseLatency: context.baseLatency,
		outputLatency: context.outputLatency,
		latencyHint: output.label(),
		audioWorklet: !!context.audioWorklet,
		activated: activation?.hasBeenActive,
		visibility: document.visibilityState,
		sounds: Object.keys(strudelWebaudio.soundMap.get() ?? {}).length,
		...(typeof stats?.underrunEvents === 'number' ? { underruns: stats.underrunEvents, playedS: context.currentTime } : {}),
	});
	for (const line of lines) log('info', line);
	return true;
}
