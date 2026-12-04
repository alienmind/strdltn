// Keeps the visuals that follow the sound from costing the sound, in the song's webview and in the engine page: while
// a song plays it looks at the output's underruns once a second and sets from them the frame rate of the painters, the
// inline widgets and Hydra, and how often the meters and spectra are read for the Faders and the Rack
// (src/shared/stageBudget.ts). Without `AudioContext.playbackStats` (a browser other than Chromium) it never lowers.
import { budgetNote, freshStageBudget, nextStageBudget, type StageBudget, withCeiling } from '../shared/stageBudget';
import { frameRateOf } from '../shared/drawFrame';
import { underrunCounter } from './audioHooks';

const LOOK_MS = 1000;

export interface SoundGovernorDeps {
	context(): AudioContext;
	/** The budget changed: the owner sets the frame rate and the meters' pace from it. */
	apply(budget: StageBudget): void;
	/** A line for the Output channel: the visuals stepped down, or came back. */
	note(line: string): void;
	/**
	 * Trouble of the sound that is not an underrun, since the last call: render-ahead falling behind
	 * (src/webview/renderAhead.ts). Its audio thread has little to do and never underruns, so without it the visuals
	 * would keep the cores the renderer needs (measured: the renderer ran 1.26 times slower than the song).
	 */
	strain?(): number;
}

export class SoundGovernor {
	private budget: StageBudget;
	private timer: ReturnType<typeof setInterval> | undefined;
	private underruns: (() => { events: number }) | undefined;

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
		this.timer = setInterval(() => this.look(), LOOK_MS);
	}

	/** The song stopped. The budget stays: a machine that was short of time a moment ago still is. */
	stop(): void {
		clearInterval(this.timer);
		this.timer = undefined;
		this.underruns = undefined;
	}

	private look(): void {
		const events = (this.underruns?.().events ?? 0) + (this.deps.strain?.() ?? 0);
		const next = nextStageBudget(this.budget, events, performance.now());
		const before = this.budget;
		this.budget = next;
		if (next.fps === before.fps) return;
		this.deps.apply(next);
		const line = budgetNote(before, next);
		if (line) this.deps.note(line);
	}
}
