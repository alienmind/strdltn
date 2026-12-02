// A running AudioContext renders silence on the audio thread with the song stopped, and every firmware
// worklet on it keeps running its firmware. So some seconds after the stop (the tails of the last notes
// and of a preview ring out first) the context is suspended, and the next sound resumes it. resume()
// needs no new click once the page has had one (sticky user activation): the first start of the audio
// already needed that click, through the overlay of withAudio.

const RESUME_WAIT_MS = 1500;

export interface IdleAudioHost {
	context(): AudioContext;
	/** Something still sounds or needs the clock: the song, a render, a recording. */
	busy(): boolean;
	log(level: 'info' | 'warn', message: string): void;
	asleep(): void;
	awake(): void;
}

export class IdleAudio {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private sleeping = false;

	constructor(
		private readonly host: IdleAudioHost,
		private readonly tailMs = 5000,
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
		await Promise.race([context.resume().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS))]);
		this.host.log(context.state === 'running' ? 'info' : 'warn', `audio resumed after idle: ${context.state}`);
		this.host.awake();
	}

	private async sleep(): Promise<void> {
		this.timer = undefined;
		if (this.host.busy()) return this.stopped();
		const context = this.host.context();
		if (context.state !== 'running') return;
		this.sleeping = true;
		this.host.asleep();
		// A failed suspend leaves the context running, which is only the cost this saves: safe to drop.
		await context.suspend().catch((error: unknown) => this.host.log('warn', `audio suspend failed: ${String(error)}`));
		this.host.log('info', `audio suspended while idle: ${context.state}`);
	}
}
