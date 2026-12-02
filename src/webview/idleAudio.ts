// A running AudioContext renders silence on the audio thread with the song stopped, and every firmware worklet on it
// keeps running its firmware. So some seconds after the stop (the tails of the last notes and of a preview ring out
// first) the context is suspended, and the next sound resumes it. resume() needs no new click once the page has had
// one (sticky user activation): the first start of the audio already needed that click, through the overlay of
// withAudio.

const RESUME_WAIT_MS = 1500;
export const IDLE_AFTER_MS = 5000;

export interface IdleAudioHost {
	context(): AudioContext;
	/** Something still sounds or needs the clock: the song, a render, a recording. */
	busy(): boolean;
	log(level: 'info' | 'warn', message: string): void;
}

export class IdleAudio {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private sleeping = false;

	constructor(
		private readonly host: IdleAudioHost,
		private readonly tailMs = IDLE_AFTER_MS,
	) {}

	get asleep(): boolean {
		return this.sleeping;
	}

	/** Nothing plays from now: suspend after the tails, unless something starts first. */
	stopped(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.sleep(), this.tailMs);
	}

	/** Before a sound: resumes the context if we suspended it. */
	async wake(): Promise<void> {
		clearTimeout(this.timer);
		this.timer = undefined;
		if (!this.sleeping) return;
		this.sleeping = false;
		const context = this.host.context();
		const resumed = context.resume().catch((error: unknown) => this.host.log('warn', `audio resume failed: ${String(error)}`));
		await Promise.race([resumed, new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS))]);
		this.host.log(context.state === 'running' ? 'info' : 'warn', `audio resumed after idle: ${context.state}`);
	}

	/** A sound with the song stopped (a knob of a firmware): wake, then idle again. */
	async briefly(): Promise<void> {
		await this.wake();
		if (!this.host.busy()) this.stopped();
	}

	private async sleep(): Promise<void> {
		this.timer = undefined;
		if (this.host.busy()) return this.stopped();
		const context = this.host.context();
		if (context.state !== 'running') return;
		this.sleeping = true;
		// A failed suspend leaves the context running, which is only the cost this saves.
		await context.suspend().catch((error: unknown) => this.host.log('warn', `audio suspend failed: ${String(error)}`));
		this.host.log('info', `audio suspended while idle: ${context.state}`);
	}
}
