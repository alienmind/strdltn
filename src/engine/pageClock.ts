// The clock of the page's scheduler. Upstream's Cyclist (@strudel/core 1.2.6) takes `getTime` and its timers from the
// repl, and nothing else of its timing can be set from outside: its latency (0.1 s) and its window (200 ms) are fixed.
// So the page gives it a clock `lead` seconds ahead of the audio clock: every note is scheduled that much earlier
// before it sounds, which leaves a busy main thread more time, and an edit is heard that much later. The page's clock
// for the views (`clock` in src/engine/engine.ts) takes the lead off again: it is what is heard. The ticks are the
// webview's (every 25 ms, src/webview/schedulerTick.ts).
import type { PageClockOptions } from '../shared/pageTiming';
import { schedulerTimers } from '../webview/schedulerTick';

export class PageClock {
	private readonly context: () => AudioContext;
	readonly options: PageClockOptions;

	constructor(context: () => AudioContext, options: PageClockOptions) {
		this.context = context;
		this.options = options;
	}

	/** The scheduler's time: the audio clock plus the lead. */
	readonly getTime = (): number => this.context().currentTime + this.options.lead;

	readonly timers = schedulerTimers;
}
