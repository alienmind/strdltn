// Experiments of the audio and memory investigation, each behind a switch of perfFlags.ts. Off by default: with no
// switch set, every function here leaves the page as it was.
import { perfFlag, perfValue } from './perfFlags';

interface Webaudio {
	setAudioContext(context: AudioContext): AudioContext;
	getAudioContext(): AudioContext;
}

/**
 * `latency=<interactive|balanced|playback|seconds>` and `rate=<hz>`: our own AudioContext with these options, handed
 * to superdough before anything asks it for one (superdough makes `new AudioContext()` with no options).
 */
export function perfAudioContext(webaudio: Webaudio): void {
	const latency = perfValue('latency');
	const rate = perfValue('rate');
	if (!latency && !rate) return;
	const options: AudioContextOptions = {};
	if (latency) options.latencyHint = /^[\d.]+$/.test(latency) ? Number(latency) : (latency as AudioContextLatencyCategory);
	if (rate) options.sampleRate = Number(rate);
	webaudio.setAudioContext(new AudioContext(options));
}

type Tick = () => void;

/**
 * Timers for the scheduler (StrudelMirror passes them to the Cyclist's clock, zyklus). The clock asks for a call every
 * 100 ms and each call schedules everything up to 200 ms ahead; a call that comes more than about 100 ms late finds
 * its first slot already past and drops it ("skip query: too late"). Calling it more often keeps the same 200 ms
 * window but moves its edge forward in smaller steps, so a stall of the main thread has nearly 200 ms of room.
 * - `tick=<ms>`: a main-thread setInterval at that period.
 * - `worker-tick=<ms>`: the period comes from a Worker's timer (not throttled in a hidden page); the call itself
 *   still runs on the main thread.
 */
export function perfSchedulerTimers(): { setInterval?: (fn: Tick, ms: number) => unknown; clearInterval?: (id: unknown) => void } {
	const tick = Number(perfValue('tick'));
	if (tick > 0) return { setInterval: (fn) => setInterval(fn, tick), clearInterval: (id) => clearInterval(id as number) };
	const workerTick = Number(perfValue('worker-tick'));
	if (!(workerTick > 0)) return {};
	const source = `let id; onmessage = (e) => { clearInterval(id); if (e.data > 0) id = setInterval(() => postMessage(0), e.data); };`;
	return {
		setInterval: (fn) => {
			const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
			worker.onmessage = () => fn();
			worker.postMessage(workerTick);
			return worker;
		},
		clearInterval: (worker) => (worker as Worker | undefined)?.terminate(),
	};
}

/** `latency-extra=<s>`: every note a fixed time later than the scheduler asks, for more room before it is due. */
export function perfExtraLatency(): number {
	return Number(perfValue('latency-extra')) || 0;
}

/** `meters-off`: no per-chain meter nodes and no meter reads. */
export function perfMetersOff(): boolean {
	return perfFlag('meters-off');
}

let suspendTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * `suspend-stopped`: the AudioContext is suspended 3 s after a stop (time for release tails), so a stopped engine
 * renders nothing. Play resumes it through withAudio(), which already resumes a context that is not running.
 */
export function perfTransport(started: boolean, webaudio: Webaudio): void {
	if (!perfFlag('suspend-stopped')) return;
	clearTimeout(suspendTimer);
	if (started) return;
	suspendTimer = setTimeout(() => {
		const context = webaudio.getAudioContext();
		if (context.state === 'running') void context.suspend();
	}, 3000);
}
