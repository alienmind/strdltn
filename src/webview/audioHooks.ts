// The browser hooks of the audio probe (src/webview/audioProbe.ts). Each one installs itself and returns the function
// that takes it away again, so nothing of the probe stays in the page after a measurement. They use only the Web
// Audio API and the DOM, so the same code runs in our webview and pasted into the console of upstream's page.
import { isSkipMessage } from '../shared/audioProbe';

export type Cleanup = () => void;

type Start = (this: AudioScheduledSourceNode, ...args: unknown[]) => void;

/**
 * Calls `onStart` with the node and the time given to start(), for every source node that starts. AudioBufferSourceNode
 * declares its own start() (it takes an offset and a duration), so its prototype is patched as well as the base one;
 * the samples of superdough start there.
 */
export function hookStarts(onStart: (node: AudioScheduledSourceNode, when: number | undefined) => void, failed: (error: unknown) => void): Cleanup {
	const prototypes = [AudioScheduledSourceNode, AudioBufferSourceNode, OscillatorNode, ConstantSourceNode]
		.map((type) => type.prototype as unknown as { start: Start })
		.filter((prototype) => Object.prototype.hasOwnProperty.call(prototype, 'start'));
	const originals = prototypes.map((prototype) => prototype.start);
	prototypes.forEach((prototype, i) => {
		const original = originals[i]!;
		prototype.start = function (this: AudioScheduledSourceNode, ...args: unknown[]) {
			try {
				onStart(this, typeof args[0] === 'number' ? args[0] : undefined);
			} catch (error) {
				// A fault of the probe must never cost a note: it is reported, and the note starts below.
				failed(error);
			}
			return original.apply(this, args);
		};
	});
	return () => prototypes.forEach((prototype, i) => (prototype.start = originals[i]!));
}

/**
 * Calls `onSkip` for each note superdough drops as too late. It says so through upstream's logger (the `strudel.log`
 * event), except "cannot schedule sounds in the past", which goes to console.warn. The logger drops a line equal to
 * the one before within 1 s, so a burst of skips of one sample counts once: the count is a lower bound.
 */
export function hookSkips(onSkip: () => void): Cleanup {
	const listener = (event: Event) => {
		if (isSkipMessage(String((event as CustomEvent<{ message?: unknown }>).detail?.message ?? ''))) onSkip();
	};
	document.addEventListener('strudel.log', listener);
	const warn = console.warn;
	console.warn = (...args: unknown[]) => {
		if (isSkipMessage(String(args[0]))) onSkip();
		warn.apply(console, args);
	};
	return () => {
		document.removeEventListener('strudel.log', listener);
		console.warn = warn;
	};
}

/** Calls `onTask` with the start (performance.now() time) and length in ms of each main thread task over 50 ms. Undefined where the browser has no longtask entries. */
export function hookLongTasks(onTask: (startTime: number, ms: number) => void): Cleanup | undefined {
	if (!PerformanceObserver.supportedEntryTypes?.includes('longtask')) return undefined;
	const observer = new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) onTask(entry.startTime, entry.duration);
	});
	observer.observe({ type: 'longtask' });
	return () => observer.disconnect();
}

interface RenderCapacity extends EventTarget {
	start(options?: { updateInterval?: number }): void;
	stop(): void;
}

interface CapacityUpdate extends Event {
	peakLoad: number;
	underrunRatio: number;
}

/** How often the audio thread reports its load, s: several times per bar at 133 bpm. */
const CAPACITY_INTERVAL_S = 0.25;

/**
 * Chromium's AudioContext.renderCapacity: the load of the audio thread and the share of render quanta that missed
 * their deadline. Undefined where the context has none.
 */
export function hookRenderCapacity(context: AudioContext, onUpdate: (peakLoad: number, underrunRatio: number) => void): Cleanup | undefined {
	const capacity = (context as AudioContext & { renderCapacity?: RenderCapacity }).renderCapacity;
	if (!capacity || typeof capacity.start !== 'function') return undefined;
	const listener = (event: Event) => {
		const update = event as CapacityUpdate;
		if (typeof update.peakLoad === 'number') onUpdate(update.peakLoad, typeof update.underrunRatio === 'number' ? update.underrunRatio : 0);
	};
	capacity.addEventListener('update', listener);
	capacity.start({ updateInterval: CAPACITY_INTERVAL_S });
	return () => {
		capacity.removeEventListener('update', listener);
		capacity.stop();
	};
}

interface PlaybackStats {
	underrunEvents: number;
	underrunDuration: number;
}

/**
 * Chromium's AudioContext.playbackStats: the output underruns so far. Returns a function that gives the underruns
 * since its last call, or undefined where the context has no such stats.
 */
export function underrunCounter(context: AudioContext): (() => { events: number; seconds: number }) | undefined {
	const read = () => (context as AudioContext & { playbackStats?: Partial<PlaybackStats> }).playbackStats;
	const first = read();
	if (typeof first?.underrunEvents !== 'number') return undefined;
	let events = first.underrunEvents;
	let seconds = first.underrunDuration ?? 0;
	return () => {
		const now = read();
		const delta = { events: (now?.underrunEvents ?? events) - events, seconds: (now?.underrunDuration ?? seconds) - seconds };
		events = now?.underrunEvents ?? events;
		seconds = now?.underrunDuration ?? seconds;
		return delta;
	};
}
