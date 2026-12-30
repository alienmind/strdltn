// Keeps the visuals that follow the sound from costing the sound, in the song's webview and in the engine page: while
// a song plays it looks at the output's underruns once a second and sets from them the frame rate of the painters, the
// inline widgets and Hydra, and how often the meters and spectra are read for the Faders and the Rack
// (src/shared/stageBudget.ts). Without `AudioContext.playbackStats` (a browser other than Chromium) it never lowers.
// Given the scheduler, it also counts the slots the scheduler dropped: the engine page's audio thread is real-time and
// does not underrun on a busy machine, its scheduler on the main thread drops slots instead.
import { budgetNote, freshStageBudget, nextStageBudget, type StageBudget, withCeiling } from '../shared/stageBudget';
import { frameRateOf } from '../shared/drawFrame';
import { droppedBetween } from '../shared/stutter';
import { underrunCounter } from './audioHooks';
import { type SlotScheduler, watchSlots } from './slotWatch';

const LOOK_MS = 1000;
/** The start of a play, not looked at: its samples load, and the audio threads are raised in its first second. */
const SETTLE_MS = 2000;

export interface SoundGovernorDeps {
	context(): AudioContext;
	/** The budget changed: the owner sets the frame rate and the meters' pace from it. */
	apply(budget: StageBudget): void;
	/** A line for the Output channel: the visuals stepped down, or came back. */
	note(line: string): void;
	/** The scheduler whose dropped slots count as trouble too; without it only underruns do. */
	scheduler?(): SlotScheduler | undefined;
}

export class SoundGovernor {
	private budget: StageBudget;
	private timer: ReturnType<typeof setInterval> | undefined;
	private startedAt = 0;
	private underruns: (() => { events: number }) | undefined;
	/** Slots the scheduler dropped since the last look, and the end of the watch. */
	private dropped = 0;
	private unwatch: (() => void) | undefined;

	constructor(
		private readonly deps: SoundGovernorDeps,
		ceiling: unknown,
	) {
		this.budget = freshStageBudget(performance.now(), ceiling);
	}

	get state(): { fps: number; lowered: number } {
		return { fps: this.budget.fps, lowered: this.budget.lowered };
	}

	/** The frame-rate setting, sent with every change of the settings: a new value starts the visuals over at it. */
	setCeiling(ceiling: unknown): void {
		if (frameRateOf(ceiling) === this.budget.ceiling) return;
		this.budget = withCeiling(this.budget, ceiling, performance.now());
		this.deps.apply(this.budget);
	}

	start(): void {
		if (this.timer) return;
		// A count taken now: what underran before this play (the start of the context) is not held against the visuals.
		this.underruns = underrunCounter(this.deps.context());
		this.watchDrops();
		this.startedAt = performance.now();
		this.timer = setInterval(() => this.look(), LOOK_MS);
	}

	private watchDrops(): void {
		const scheduler = this.deps.scheduler?.();
		if (!scheduler) return;
		let last: number | undefined;
		this.unwatch = watchSlots(scheduler, (phase) => {
			this.dropped += droppedBetween(last, phase, scheduler.clock?.duration ?? 0.05);
			last = phase;
		});
	}

	/** The song stopped. The budget stays: a machine that was short of time a moment ago still is. */
	stop(): void {
		clearInterval(this.timer);
		this.timer = undefined;
		this.underruns = undefined;
		this.unwatch?.();
		this.unwatch = undefined;
		this.dropped = 0;
	}

	private look(): void {
		const events = (this.underruns?.().events ?? 0) + this.dropped;
		this.dropped = 0;
		// The count is read all the same, so what the start cost is not held against the next look.
		if (performance.now() - this.startedAt < SETTLE_MS) return;
		const next = nextStageBudget(this.budget, events, performance.now());
		const before = this.budget;
		this.budget = next;
		if (next.fps === before.fps) return;
		this.deps.apply(next);
		const line = budgetNote(before, next);
		if (line) this.deps.note(line);
	}
}
