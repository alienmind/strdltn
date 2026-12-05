// Where the song's scheduler in this webview is in time, and who says so. A webview that plays the song posts its
// scheduler's clock to the host for the views that follow it (the Faders, the Arrangement, the clips, the bar counter).
// A silent webview (the song sounds in the engine page, src/engine/) runs no scheduler ticks: its Cyclist starts, stops
// and holds the pattern, so the highlight, the painters and the inline widgets come from its own evaluation, and its
// `now()` is the page's clock (`engineClock` from the host). Its own ticks would query the song a second time every
// 25 ms on the cores the page needs, and drift from what is heard by the time the page took to start (spike E2 in
// doc/ARCHITECTURE.md). The page's clock reaches the views through the host, not through here.
import { cycleAt, type EngineClock, readEngineEvent } from '../shared/engineEvents.ts';
import { SCHEDULER_TICK_MS } from './schedulerTick.ts';

/** The part of upstream's Cyclist this reads. */
export interface ClockScheduler {
	started?: boolean;
	cps?: number;
	now(): number;
}

export interface SongClockDeps {
	/** True when the song sounds in the engine page and this webview only draws it. */
	silent(): boolean;
	scheduler(): ClockScheduler | undefined;
	post(clock: EngineClock): void;
	/** The cycle the first change that waits lands on, after `cycle` (src/webview/launches.ts). */
	lands?(cycle: number): number | undefined;
	wallNow?(): number;
}

/** How often at least a playing webview posts its clock. */
export const CLOCK_EVERY_MS = 400;

export class SongClock {
	private engine: EngineClock | undefined;
	private lastSent = 0;
	private readonly deps: SongClockDeps;
	private readonly wallNow: () => number;

	constructor(deps: SongClockDeps) {
		this.deps = deps;
		this.wallNow = deps.wallNow ?? Date.now;
	}

	/** The Cyclist's timers: ticks every 25 ms (src/webview/schedulerTick.ts), none at all while silent. */
	readonly timers = {
		setInterval: (tick: () => void): ReturnType<typeof setInterval> | undefined => (this.deps.silent() ? undefined : setInterval(tick, SCHEDULER_TICK_MS)),
		clearInterval: (id: ReturnType<typeof setInterval> | undefined): void => clearInterval(id),
	};

	/** The scheduler's `now()` becomes the engine page's cycle while silent and once the page's clock came. */
	follow(scheduler: ClockScheduler): void {
		const own = scheduler.now.bind(scheduler);
		scheduler.now = () => (this.engine && this.deps.silent() ? cycleAt(this.engine, this.wallNow()) : own());
	}

	/** The engine page's clock, from the host. */
	setEngineClock(clock: EngineClock): void {
		this.engine = clock;
	}

	/** A message of the host: true when it was the page's clock, taken here. */
	message(message: unknown): boolean {
		const event = readEngineEvent(message);
		if (event?.type !== 'engineClock') return false;
		this.setEngineClock(event.clock);
		return true;
	}

	/** The song stopped here: the next play waits for the page's new clock. */
	stopped(): void {
		this.engine = undefined;
	}

	/** Posts the scheduler's clock to the host, unless the page's clock goes there instead. */
	post(): void {
		const scheduler = this.deps.scheduler();
		if (this.deps.silent() || !scheduler?.started) return;
		const cycle = Number(scheduler.now());
		const cps = Number(scheduler.cps ?? 0.5);
		if (!Number.isFinite(cycle) || !Number.isFinite(cps) || cps <= 0) return;
		this.lastSent = this.wallNow();
		const lands = this.deps.lands?.(cycle);
		this.deps.post({ cycle, cps, at: this.lastSent, ...(lands === undefined ? {} : { lands }) });
	}

	/** Posts it when the last one is `CLOCK_EVERY_MS` old: called on every frame of the level stream. */
	postIfDue(): void {
		if (this.wallNow() - this.lastSent >= CLOCK_EVERY_MS) this.post();
	}
}
