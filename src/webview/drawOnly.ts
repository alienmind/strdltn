// A page that draws a song another page plays (role 'mirror', `strdltn.experimental.sharedEngine`). It evaluates the
// same code itself, so the highlight, the painters and the inline widgets come from its own pattern, and it takes the
// time from the engine's clock: no note is played here and no event crosses between the pages, only a clock a few
// times a second.
import { cycleAt, type EngineClock } from '../shared/engineEvents.ts';

interface Scheduler {
	now(): number;
}

/**
 * Repl options of a page that plays nothing: no output, the wall clock instead of an AudioContext (which would need a
 * click to run), and no tick loop. Upstream's Cyclist only schedules notes on its ticks; drawing reads `now()` and the
 * pattern, so without ticks the scheduler still starts, stops and holds the pattern, and queries nothing.
 */
export const silentReplOptions = {
	defaultOutput: (): undefined => undefined,
	getTime: (): number => performance.now() / 1000,
	setInterval: (): number => 0,
	clearInterval: (): undefined => undefined,
};

export class DrawOnly {
	/** True in a mirror page, from its `init`. */
	on = false;
	/** Stops the drawing of this page only. Set in a mirror page, where Stop of the page itself asks the engine. */
	stopHere: (() => unknown) | undefined;
	private clock: EngineClock | undefined;

	private readonly wallNow: () => number;

	constructor(wallNow: () => number = Date.now) {
		this.wallNow = wallNow;
	}

	setClock(clock: EngineClock): void {
		this.clock = clock;
	}

	/** The scheduler's `now()` becomes the engine's cycle, so everything drawn here is in the engine's time. */
	follow(scheduler: Scheduler): void {
		const own = scheduler.now.bind(scheduler);
		scheduler.now = () => (this.clock ? cycleAt(this.clock, this.wallNow()) : own());
	}
}
