import { emptyStutter, recordSlot, type StutterState, type StutterSummary, summarizeStutter } from '../shared/stutter';

/** The part of upstream's Cyclist the probe reads. */
interface Scheduler {
	lastTick: number;
	latency?: number;
	pattern: unknown;
	clock?: { duration?: number };
}

interface PlaybackStats {
	underrunEvents?: number;
	underrunDuration?: number;
}

export interface StutterReport extends StutterSummary {
	wallS: number;
	/** Output underruns since start(), from Chrome's AudioContext.playbackStats; null where it does not exist. */
	underruns: number | null;
	longTasks: { count: number; maxMs: number };
}

/**
 * For the integration test and the measuring harness: how late the scheduler wakes up, the slots it drops and the
 * output underruns, over a window that start() opens. Nothing is installed until start() is called.
 *
 * Upstream's Cyclist reads `pattern` once per slot that it queries, right after it sets `lastTick` to the slot's
 * phase, and skips the read for a slot that is already late. An accessor on the instance therefore sees every queried
 * slot without a change to the scheduler.
 */
export class StutterProbe {
	private state: StutterState = emptyStutter();
	private watched: Scheduler | undefined;
	private startedAt = 0;
	private underrunsAtStart: number | undefined;
	private longTasks: number[] = [];
	private observer: PerformanceObserver | undefined;
	private lastSeen = -1;

	constructor(
		private readonly scheduler: () => Scheduler | undefined,
		private readonly audio: () => AudioContext,
	) {}

	start(): boolean {
		const scheduler = this.scheduler();
		if (!scheduler) return false;
		if (this.watched !== scheduler) this.watch(scheduler);
		this.state = emptyStutter();
		this.longTasks = [];
		this.startedAt = performance.now();
		this.underrunsAtStart = this.playbackStats()?.underrunEvents;
		this.observeLongTasks();
		return true;
	}

	read(): StutterReport {
		const underruns = this.playbackStats()?.underrunEvents;
		return {
			...summarizeStutter(this.state),
			wallS: Math.round((performance.now() - this.startedAt) / 100) / 10,
			underruns: underruns === undefined || this.underrunsAtStart === undefined ? null : underruns - this.underrunsAtStart,
			longTasks: { count: this.longTasks.length, maxMs: this.longTasks.length ? Math.round(Math.max(...this.longTasks)) : 0 },
		};
	}

	private watch(scheduler: Scheduler): void {
		this.watched = scheduler;
		let pattern = scheduler.pattern;
		Object.defineProperty(scheduler, 'pattern', {
			configurable: true,
			get: () => {
				this.slot(scheduler);
				return pattern;
			},
			set: (value: unknown) => {
				pattern = value;
			},
		});
	}

	private slot(scheduler: Scheduler): void {
		const phase = scheduler.lastTick;
		// setPattern and other readers outside a slot read `pattern` too: the same phase is not a new slot.
		if (phase === this.lastSeen) return;
		this.lastSeen = phase;
		const margin = phase + (scheduler.latency ?? 0.1) - this.audio().currentTime;
		recordSlot(this.state, phase, scheduler.clock?.duration ?? 0.05, margin, performance.now());
	}

	private playbackStats(): PlaybackStats | undefined {
		return (this.audio() as AudioContext & { playbackStats?: PlaybackStats }).playbackStats;
	}

	private observeLongTasks(): void {
		if (this.observer) return;
		try {
			this.observer = new PerformanceObserver((list) => {
				for (const entry of list.getEntries()) this.longTasks.push(entry.duration);
			});
			this.observer.observe({ type: 'longtask' });
		} catch {
			// A Chromium without the longtask entry type: the probe reports 0 long tasks, the rest still works.
			this.observer = undefined;
		}
	}
}
