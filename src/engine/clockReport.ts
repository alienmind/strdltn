// Where the page's song is in time, sent up to the extension host while it plays: the song's webview draws in this time
// instead of running a scheduler of its own (src/webview/engineFollow.ts), and the views that follow the clock get it.
// One clock a few times a second is enough: a follower moves it on by the wall clock (`cycleAt`).
import type { EngineClock } from '../shared/engineEvents';

/** The webview posted its own clock at least this often; the same here. */
const EVERY_MS = 400;

export class ClockReport {
	private timer: ReturnType<typeof setInterval> | undefined;

	constructor(
		private readonly clock: () => EngineClock | undefined,
		private readonly send: (clock: EngineClock) => void,
	) {}

	/** Sends the clock now, when the song plays: after an evaluation, a seek, a jump that landed. */
	now(): void {
		const clock = this.clock();
		if (clock) this.send(clock);
	}

	toggled(started: boolean): void {
		clearInterval(this.timer);
		this.timer = started ? setInterval(() => this.now(), EVERY_MS) : undefined;
		this.now();
	}
}
