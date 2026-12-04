// Starting the AudioContext without a click. The page is launched with Chrome's
// `--autoplay-policy=no-user-gesture-required`, and then it just starts. Opened in an ordinary browser, the context
// stays suspended until a click in the page: one overlay asks for it, and the play that waited runs after the click.
import * as strudelWebaudio from '@strudel/webaudio';

/** How long initAudio() and resume() may take: both stay pending for ever when the browser wants a click first. */
const INIT_WAIT_MS = 3000;
const RESUME_WAIT_MS = 1500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class AudioStart {
	private waiting: (() => unknown) | undefined;

	constructor(
		private readonly overlay: HTMLElement,
		private readonly changed: () => void,
	) {
		overlay.addEventListener('click', () => void this.clicked());
	}

	get needsClick(): boolean {
		return !!this.waiting;
	}

	/** Runs `action` with the context running: now, or after the click on the overlay. False when it has to wait. */
	async run(action: () => unknown): Promise<boolean> {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		await Promise.race([strudelWebaudio.initAudio(), wait(INIT_WAIT_MS)]);
		// A refused resume() is not an error here: the state is read right after, and the overlay takes over.
		if (context.state !== 'running') await Promise.race([context.resume().catch(() => undefined), wait(RESUME_WAIT_MS)]);
		if (context.state === 'running') {
			await action();
			return true;
		}
		this.waiting = action;
		this.overlay.hidden = false;
		this.changed();
		return false;
	}

	private async clicked(): Promise<void> {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		// The click is the gesture: resume while it counts, before anything is awaited.
		const resumed = context.resume();
		await Promise.race([strudelWebaudio.initAudio(), wait(INIT_WAIT_MS)]);
		await resumed;
		this.overlay.hidden = true;
		const action = this.waiting;
		this.waiting = undefined;
		this.changed();
		await action?.();
	}
}
