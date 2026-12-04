// Keeps the stage from costing the sound: while a song plays it looks at the output's underruns once a second and
// sets the frame rate of the painters and Hydra from them (src/shared/stageBudget.ts). Without
// `AudioContext.playbackStats` (a browser other than Chromium) it never lowers the rate.
import { freshStageBudget, nextStageBudget, type StageBudget } from '../../../src/shared/stageBudget';
import { underrunCounter } from '../../../src/webview/audioHooks';

const LOOK_MS = 1000;

export class StageGovernor {
	private budget: StageBudget;
	private timer: ReturnType<typeof setInterval> | undefined;
	private underruns: (() => { events: number }) | undefined;

	constructor(
		private readonly context: () => AudioContext,
		private readonly setFrameRate: (fps: number) => void,
		ceiling: number,
	) {
		this.budget = freshStageBudget(performance.now(), ceiling);
	}

	get state(): { fps: number; lowered: number } {
		return { fps: this.budget.fps, lowered: this.budget.lowered };
	}

	start(): void {
		if (this.timer) return;
		// A count taken now: what underran before this play (the start of the context) is not held against the stage.
		this.underruns = underrunCounter(this.context());
		this.timer = setInterval(() => this.look(), LOOK_MS);
	}

	stop(): void {
		clearInterval(this.timer);
		this.timer = undefined;
		this.underruns = undefined;
	}

	private look(): void {
		const events = this.underruns?.().events ?? 0;
		const next = nextStageBudget(this.budget, events, performance.now());
		if (next.fps !== this.budget.fps) this.setFrameRate(next.fps);
		this.budget = next;
	}
}
