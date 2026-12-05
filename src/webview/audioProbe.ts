// The audio probe: measures, bar by bar, what a listener hears while a song plays (see src/shared/audioProbe.ts for
// the numbers and why the lead of each node start is the heard one). The same class runs in our webview, for
// `strdltn: Measure audio`, and bundled alone (src/webview/audioProbeConsole.ts) in the console of upstream's page.
import { barWindow, type CycleClock, cycleAt, emptyTally, overdueMs, probeStep, type ProbeTally, recordDropped, recordLoad, recordLongTask, recordSkip, recordStart, recordUnderruns, summarizeAudio } from '../shared/audioProbe';
import type { AudioMeasurement, PageAudioFacts } from '../shared/audioReport';
import { emptyStutter, recordSlot, type StutterState } from '../shared/stutter';
import { type Cleanup, hookLongTasks, hookRenderCapacity, hookSkips, hookStarts, underrunCounter } from './audioHooks';
import { type SlotScheduler, watchSlots } from './slotWatch';

/** The part of upstream's Cyclist the probe reads. */
export interface ProbeScheduler extends SlotScheduler {
	cps?: number;
	started?: boolean;
	num_ticks_since_cps_change?: number;
	num_cycles_at_cps_change?: number;
	seconds_at_cps_change?: number;
}

export interface ProbeOptions {
	scheduler: () => ProbeScheduler | undefined;
	/** The engine's context. Undefined until known: the probe then takes the context of the first node that starts. */
	context: () => AudioContext | undefined;
	/** The tempo for bars from the audio clock, when no scheduler is in reach. */
	cps: number;
	/** The `latencyHint` the page made its context with; none on upstream's page. */
	latencyHint?: () => string | undefined;
}

/** How often the probe looks at the clock, ms. */
const TICK_MS = 100;
/** A measurement that has seen no AudioContext by then ends: nothing plays. */
const NO_AUDIO_MS = 10_000;

interface Run {
	bars: number;
	startedAt: number;
	/** The song was seen playing during this measurement: a stop after that ends it. */
	seenStarted: boolean;
	window?: { warmUp: number; first: number; last: number };
	/** performance.now() when the window was set. */
	windowAt?: number;
	done: (measurement: AudioMeasurement) => void;
}

export class AudioProbe {
	private tally: ProbeTally = emptyTally({ renderCapacity: false, playbackStats: false, longTasks: false, scheduler: false });
	private stutter: StutterState = emptyStutter();
	private cleanups: Cleanup[] = [];
	private context: AudioContext | undefined;
	private scheduler: ProbeScheduler | undefined;
	private underruns: (() => { events: number; seconds: number }) | undefined;
	private clockZero = 0;
	private notes: string[] = [];
	private run: Run | undefined;

	constructor(private readonly options: ProbeOptions) {}

	get running(): boolean {
		return !!this.run;
	}

	/** Measures `bars` bars after a warm-up bar and resolves with the result. One measurement at a time. */
	measure(bars: number): Promise<AudioMeasurement> {
		if (this.run) return Promise.reject(new Error('a measurement is running'));
		this.tally = emptyTally({ renderCapacity: false, playbackStats: false, longTasks: false, scheduler: false });
		this.stutter = emptyStutter();
		this.notes = [];
		this.context = undefined;
		this.scheduler = undefined;
		return new Promise((done) => {
			this.run = { bars, startedAt: performance.now(), seenStarted: false, done };
			this.cleanups.push(hookStarts((node, when) => this.started(node, when), (error) => this.note(`a start was not counted: ${String(error)}`)));
			this.cleanups.push(hookSkips(() => this.atNow((bar) => recordSkip(this.tally, bar))));
			this.hookLongTasks();
			const timer = setInterval(() => this.tick(), TICK_MS);
			this.cleanups.push(() => clearInterval(timer));
			this.tick();
		});
	}

	/** Ends the measurement now, with the whole bars it has. */
	stop(): void {
		if (this.run) this.finish('stopped');
	}

	private tick(): void {
		const run = this.run;
		if (!run) return;
		if (!this.context) this.adopt(this.options.context());
		const context = this.context;
		if (!context) {
			if (performance.now() - run.startedAt > NO_AUDIO_MS) this.finish('stopped');
			return;
		}
		if (!this.scheduler) this.adoptScheduler();
		const scheduler = this.scheduler;
		const step = probeStep({ started: scheduler?.started, ticks: scheduler?.num_ticks_since_cps_change, seenStarted: run.seenStarted, windowSet: !!run.window, waitedMs: performance.now() - run.startedAt });
		if (scheduler?.started) run.seenStarted = true;
		if (step === 'stopped') return this.finish('stopped');
		if (step === 'wait') return;
		if (!run.window) {
			run.window = barWindow(this.cycleAt(context.currentTime), run.bars);
			run.windowAt = performance.now();
		}
		const delta = this.underruns?.();
		if (delta && (delta.events || delta.seconds)) this.atNow((bar) => recordUnderruns(this.tally, bar, delta.events, delta.seconds));
		const cycle = this.cycleAt(context.currentTime);
		if (cycle >= run.window.last + 1) return this.finish('done');
		if (performance.now() - (run.windowAt ?? 0) > overdueMs(run.bars, this.cycleClock()?.cps ?? this.options.cps)) {
			this.note(`the bars did not end: cycle ${cycle.toFixed(2)} heard, bars ${run.window.first} to ${run.window.last}, ${this.clockLine()}`);
			this.finish('stopped');
		}
	}

	/** The clock the bars come from, for a note when they do not end. */
	private clockLine(): string {
		const s = this.scheduler;
		if (!s) return `no scheduler, the context's clock at ${this.context?.currentTime.toFixed(2)} s`;
		return `scheduler started ${s.started}, ticks ${s.num_ticks_since_cps_change}, cycles at the tempo change ${s.num_cycles_at_cps_change}, seconds ${s.seconds_at_cps_change}, context ${this.context?.currentTime.toFixed(2)} s`;
	}

	/** The engine's context, once known: the hooks that need it, and the scheduler that gives the bars. */
	private adopt(context: AudioContext | undefined): void {
		if (!context || this.context) return;
		this.context = context;
		this.clockZero = context.currentTime;
		const { sources } = this.tally;
		try {
			const capacity = hookRenderCapacity(context, (peak, ratio) => this.atNow((bar) => recordLoad(this.tally, bar, peak, ratio)));
			if (capacity) this.cleanups.push(capacity);
			sources.renderCapacity = !!capacity;
		} catch (error) {
			this.note(`renderCapacity did not start: ${String(error)}`);
		}
		this.underruns = underrunCounter(context);
		sources.playbackStats = !!this.underruns;
		this.adoptScheduler();
	}

	/** Upstream's Cyclist, once in reach: looked for again on every tick until found. */
	private adoptScheduler(): void {
		const scheduler = this.options.scheduler();
		if (!scheduler || typeof scheduler.lastTick !== 'number') return;
		this.scheduler = scheduler;
		this.tally.sources.scheduler = true;
		this.cleanups.push(watchSlots(scheduler, (phase) => this.slot(scheduler, phase)));
	}

	private hookLongTasks(): void {
		try {
			const cleanup = hookLongTasks((startTime, ms) => {
				const context = this.context;
				// The task began this long before now on the audio clock too.
				if (context) recordLongTask(this.tally, this.barAt(context.currentTime - (performance.now() - startTime) / 1000), ms);
			});
			if (cleanup) this.cleanups.push(cleanup);
			this.tally.sources.longTasks = !!cleanup;
		} catch (error) {
			this.note(`long tasks are not observed: ${String(error)}`);
		}
	}

	private started(node: AudioScheduledSourceNode, when: number | undefined): void {
		if (!this.context && node.context instanceof AudioContext) this.adopt(node.context);
		const context = this.context;
		if (!context || node.context !== context) return;
		const now = context.currentTime;
		recordStart(this.tally, this.barAt(when && when > 0 ? when : now), when, now);
	}

	/** A slot the scheduler queried: the slots it dropped before it count in the bar they would have played in. */
	private slot(scheduler: ProbeScheduler, phase: number): void {
		const context = this.context;
		if (!context) return;
		const latency = scheduler.latency ?? 0.1;
		const before = this.stutter.dropped;
		recordSlot(this.stutter, phase, scheduler.clock?.duration ?? 0.05, phase + latency - context.currentTime, performance.now());
		recordDropped(this.tally, this.barAt(phase + latency), this.stutter.dropped - before);
	}

	private atNow(record: (bar: number) => void): void {
		if (this.context) record(this.barAt(this.context.currentTime));
	}

	private barAt(time: number): number {
		return Math.floor(this.cycleAt(time));
	}

	/** The cycle heard at audio time `time`: from the scheduler when it is upstream's Cyclist, else from the tempo given. */
	private cycleAt(time: number): number {
		const clock = this.cycleClock();
		return clock ? cycleAt(clock, time) : (time - this.clockZero) * this.options.cps;
	}

	private cycleClock(): CycleClock | undefined {
		const s = this.scheduler;
		if (!s || typeof s.cps !== 'number' || typeof s.seconds_at_cps_change !== 'number' || typeof s.num_cycles_at_cps_change !== 'number') return undefined;
		return { cps: s.cps, latency: s.latency ?? 0.1, num_cycles_at_cps_change: s.num_cycles_at_cps_change, seconds_at_cps_change: s.seconds_at_cps_change };
	}

	private note(text: string): void {
		if (this.notes.length < 20) this.notes.push(text);
	}

	private finish(ended: PageAudioFacts['ended']): void {
		const run = this.run;
		if (!run) return;
		this.run = undefined;
		for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
		const context = this.context;
		const heard = context ? Math.floor(this.cycleAt(context.currentTime)) : 0;
		const planned = run.window ?? { warmUp: 0, first: 1, last: 0 };
		// Cut short: only the whole bars heard so far.
		const window = ended === 'done' ? planned : { ...planned, last: Math.min(planned.last, heard - 1) };
		const { summary, rows } = summarizeAudio(this.tally, window.first, window.last);
		run.done({ page: this.pageFacts(ended), window, summary, rows });
	}

	private pageFacts(ended: PageAudioFacts['ended']): PageAudioFacts {
		const context = this.context;
		const clock = this.cycleClock();
		return {
			userAgent: navigator.userAgent,
			sampleRate: context?.sampleRate ?? 0,
			baseLatency: context?.baseLatency ?? null,
			outputLatency: context?.outputLatency ?? null,
			latencyHint: this.options.latencyHint?.(),
			barSource: clock ? 'scheduler' : 'clock',
			cps: clock?.cps ?? this.options.cps,
			sources: { ...this.tally.sources },
			ended,
			...(this.notes.length ? { notes: [...this.notes] } : {}),
		};
	}
}
