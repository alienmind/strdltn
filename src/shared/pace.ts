/**
 * Lets one frame in `every` through. While the sound is short of time (src/webview/soundGovernor.ts) the meters and
 * spectra are read and sent less often, and the timers keep their pace: the clock and the limiter ride on the levels'.
 */
export class Pace {
	private every = 1;
	private count = 0;

	set(factor: number): void {
		this.every = Math.max(1, Math.round(factor));
	}

	due(): boolean {
		this.count = (this.count + 1) % this.every;
		return this.count === 0;
	}
}
