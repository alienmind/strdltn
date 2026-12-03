import { emptyStutter, recordSlot, type StutterState, type StutterSummary, summarizeStutter } from '../shared/stutter';
import { type SlotScheduler, watchSlots } from './slotWatch';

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
 * output underruns, over a window that start() opens. Nothing is installed until start() is called. The slots come
 * from src/webview/slotWatch.ts.
 */
export class StutterProbe {
	private state: StutterState = emptyStutter();
	private watched: SlotScheduler | undefined;
	private unwatch: (() => void) | undefined;
	private startedAt = 0;
	private underrunsAtStart: number | undefined;
	private longTasks: number[] = [];
	private observer: PerformanceObserver | undefined;

	constructor(
		private readonly scheduler: () => SlotScheduler | undefined,
		private readonly audio: () => AudioContext,
	) {}

	start(): boolean {
		const scheduler = this.scheduler();
		if (!scheduler) return false;
		if (this.watched !== scheduler) {
			this.unwatch?.();
			this.watched = scheduler;
			this.unwatch = watchSlots(scheduler, (phase) => this.slot(scheduler, phase));
		}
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

	private slot(scheduler: SlotScheduler, phase: number): void {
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
