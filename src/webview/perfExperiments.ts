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
	if (perfFlag('tick-switch')) return { setInterval: switchableInterval, clearInterval: (h) => clearInterval((h as { id?: number } | undefined)?.id) };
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

const runtime = window as unknown as { __strdltnPerfTick?: number; __strdltnPerfMetersOff?: boolean };

/**
 * `tick-switch`: a plain setInterval at the period the clock asks for (100 ms), re-armed at the period in
 * `window.__strdltnPerfTick` when a measurement sets one, so one page can be measured with both periods in turn.
 */
function switchableInterval(fn: Tick, ms: number): { id?: number } {
	const handle: { id?: number; period?: number } = {};
	const wanted = () => Number(runtime.__strdltnPerfTick) || ms;
	const arm = () => {
		clearInterval(handle.id);
		handle.period = wanted();
		handle.id = window.setInterval(tick, handle.period);
	};
	const tick = () => {
		fn();
		if (wanted() !== handle.period) arm();
	};
	arm();
	return handle;
}

/** `latency-extra=<s>`: every note a fixed time later than the scheduler asks, for more room before it is due. */
export function perfExtraLatency(): number {
	return Number(perfValue('latency-extra')) || 0;
}

/** `meters-off`: no per-chain meter nodes and no meter reads. */
export function perfMetersOff(): boolean {
	return perfFlag('meters-off') || runtime.__strdltnPerfMetersOff === true;
}

// Every AudioBuffer the page decodes or creates, held weakly, so a measurement can add up decoded audio: superdough's
// own cache is private to its module.
const buffers: { ref: WeakRef<AudioBuffer>; kind: string }[] = [];
const decode = BaseAudioContext.prototype.decodeAudioData;
BaseAudioContext.prototype.decodeAudioData = function (this: BaseAudioContext, ...args: Parameters<BaseAudioContext['decodeAudioData']>) {
	const promise = decode.apply(this, args);
	promise.then((buffer) => buffers.push({ ref: new WeakRef(buffer), kind: 'decoded' }), () => undefined);
	return promise;
};
const create = BaseAudioContext.prototype.createBuffer;
BaseAudioContext.prototype.createBuffer = function (this: BaseAudioContext, ...args: Parameters<BaseAudioContext['createBuffer']>) {
	const buffer = create.apply(this, args);
	buffers.push({ ref: new WeakRef(buffer), kind: 'created' });
	return buffer;
};

function bufferSummary(): Record<string, unknown> {
	const out: Record<string, { count: number; mb: number; seconds: number; mono: number; stereo: number; rates: Record<number, number> }> = {};
	for (const { ref, kind } of buffers) {
		const buffer = ref.deref();
		if (!buffer) continue;
		const e = (out[kind] ??= { count: 0, mb: 0, seconds: 0, mono: 0, stereo: 0, rates: {} });
		e.count++;
		e.mb += (buffer.length * buffer.numberOfChannels * 4) / 1048576;
		e.seconds += buffer.duration;
		if (buffer.numberOfChannels === 1) e.mono++;
		else e.stereo++;
		e.rates[buffer.sampleRate] = (e.rates[buffer.sampleRate] ?? 0) + 1;
	}
	for (const e of Object.values(out)) {
		e.mb = Math.round(e.mb * 10) / 10;
		e.seconds = Math.round(e.seconds);
	}
	return out;
}

/** For the measurement harness: the scheduler and the decoded audio. Read only. */
export function perfHook(scheduler: () => unknown): Record<string, () => unknown> {
	return { scheduler, buffers: bufferSummary };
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
