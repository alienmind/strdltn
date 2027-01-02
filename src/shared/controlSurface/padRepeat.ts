// Repeat on a Push: a pad that is held plays again and again, on the steps of the song, in the rate of the buttons beside the pads.
// A timer waits for each step, because the lights are refreshed too seldom for a 1/32.

/** A button held longer than this, in seconds, is back where it was when it is let go. */
const LATCH = 0.5;
/** A timer can come a little early: that part of a step counts as the step. */
const EARLY = 0.2;

export interface RepeatClock {
	/** Of the song in cycles; undefined while it stands. */
	position: number | undefined;
	/** Cycles in a second. */
	cps: number;
}

export interface RepeatTimers {
	/** In seconds. */
	now(): number;
	after(ms: number, run: () => void): () => void;
}

export const TIMERS: RepeatTimers = {
	now: () => Date.now() / 1000,
	after: (ms, run) => {
		const timer = setTimeout(run, ms);
		return () => clearTimeout(timer);
	},
};

export class PadRepeat {
	on = false;
	/** Steps of a cycle. */
	rate = 16;
	private pressed?: number;
	/** What each pad that is down plays. */
	private readonly down = new Map<string, () => void>();
	private cancel?: (() => void) | undefined;
	/** When the first pad went down, in seconds: the steps of a song that stands count from there. */
	private from = 0;
	private readonly clock: () => RepeatClock;
	private readonly timers: RepeatTimers;

	constructor(clock: () => RepeatClock, timers: RepeatTimers = TIMERS) {
		this.clock = clock;
		this.timers = timers;
	}

	/** A quick press switches it, a long one only while it lasts. */
	button(down: boolean): void {
		const now = this.timers.now();
		if (down) this.pressed = now;
		else if (this.pressed === undefined || now - this.pressed < LATCH) return;
		this.on = !this.on;
		if (!this.on) this.clear();
	}

	/** The pad sounds at once, and on each step from then on while Repeat is on. */
	press(pad: string, play: () => void): void {
		play();
		if (!this.on) return;
		if (!this.down.size) this.from = this.timers.now();
		this.down.set(pad, play);
		if (!this.cancel) this.wait();
	}

	release(pad: string): void {
		if (this.down.delete(pad) && !this.down.size) this.clear();
	}

	clear(): void {
		this.down.clear();
		this.cancel?.();
		this.cancel = undefined;
	}

	private wait(): void {
		const { position, cps } = this.clock();
		const steps = (position ?? (this.timers.now() - this.from) * cps) * this.rate;
		const left = Math.floor(steps + EARLY) + 1 - steps;
		this.cancel = this.timers.after((left / this.rate / cps) * 1000, () => {
			this.wait();
			this.down.forEach((play) => play());
		});
	}
}
