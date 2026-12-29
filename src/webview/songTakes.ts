// Record and Render of a song, in the song's webview and in the engine page (src/engine/pageTakes.ts): the recorder of
// recorder.ts on superdough's output, so a take is the whole mix as heard, firmwares included. Render plays the song
// once from its first cycle through the live engine with the speakers off. An offline render (upstream's
// renderPatternAudio) does not do: the demo comes out with most notes missing.
import * as strudelWebaudio from '@strudel/webaudio';
import { detachLimiter, reattachLimiter } from './limiter';
import { setMidiMuted } from './midi';
import { type Recorder, recorder } from './recorder';

export type TakeKind = 'record' | 'render';

/** The frames of a take that are the file; `seconds`, the song's length for a render (the take's own when not given). */
export interface TakeRange {
	from: number;
	count: number;
	seconds?: number;
}

/** The part of upstream's Cyclist a render calls. */
export interface TakeScheduler {
	started: boolean;
	cps: number;
	pattern?: { filterHaps?(keep: (hap: { whole?: { begin: { valueOf(): number } } }) => boolean): unknown };
	setPattern(pattern: unknown): void;
}

export interface SongTakesDeps {
	scheduler(): TakeScheduler | undefined;
	/** Evaluates the song and starts it. */
	play(): Promise<void>;
	stop(): void;
	/** The AudioContext runs again after a rest (the webview's IdleAudio). */
	wake(): Promise<void>;
	log(level: 'info' | 'warn', message: string): void;
	/** Where a click turns the sound on, for the error of a take that found it off: "the editor", "the engine page". */
	clickWhere: string;
	/** The take is in the recorder: `range` of it is the file. */
	done(kind: TakeKind, takes: Recorder, range: TakeRange): void | Promise<void>;
	failed(kind: TakeKind, message: string): void;
}

/** Seconds a render goes on past the song's last cycle, for the releases, rooms and delays. */
const RENDER_TAIL = 2;
/** Seconds kept before the first note: the take starts a moment before the song. */
const RENDER_PREROLL = 0.25;
/** How long a take waits for superdough's output to exist: it is built with the first note. */
const OUTPUT_WAIT_MS = 2000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function outputTap(): AudioNode | undefined {
	return (strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } } | undefined)?.output?.destinationGain;
}

export class SongTakes {
	/** One recorder for Record, Render and the test hook: they tap the same output. */
	readonly takes = recorder();
	private renderingNow = false;

	constructor(private readonly deps: SongTakesDeps) {}

	/** The render was cut off: the song stopped, also when another one started at once. */
	private cut = false;

	/** True while a render plays the song: firmwares hear that it plays, the limiter stays out. */
	get rendering(): boolean {
		return this.renderingNow;
	}

	get recording(): boolean {
		return this.takes.recording();
	}

	/**
	 * The scheduler stopped. A render looks at it every 100 ms and misses a stop that a play follows at once (another
	 * song in the engine page), so it is told.
	 */
	stopped(): void {
		this.cut = true;
	}

	/**
	 * Record on: play the song if it does not, then record what superdough sends to the speakers. Off: stop and hand
	 * over the take as heard (no scaling). The take starts when the tap is in place, so the first notes of a song that
	 * was not playing may be a beat late.
	 */
	async record(on: boolean): Promise<void> {
		const { deps, takes } = this;
		if (!on) {
			if (takes.recording()) await deps.done('record', takes, { from: 0, count: Infinity });
			return;
		}
		if (!deps.scheduler()?.started) await deps.play();
		for (let waited = 0; waited < OUTPUT_WAIT_MS && !outputTap(); waited += 100) await pause(100);
		const started = await takes.ready().then(
			() => takes.start(),
			(error) => `the recorder did not load (${error instanceof Error ? error.message : String(error)})`,
		);
		if (!started.startsWith('recording')) deps.failed('record', `${started}. Click in ${deps.clickWhere} to enable audio, then press Record again`);
		else deps.log('info', `record: ${started}`);
	}

	/**
	 * Render: the song from its first cycle, played by the live engine with the speakers muted, recorded from
	 * superdough's output, for its length and a tail. It takes as long as the song, and the file is what the song sounds
	 * like: every effect, ducking, the firmwares. MIDI is muted meanwhile, so a synth does not play along unheard. Stop
	 * ends the render without a file.
	 */
	async render(cycles: number): Promise<void> {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		let tap: AudioNode | undefined;
		try {
			if (this.takes.recording()) this.takes.stop(false);
			this.deps.stop();
			await this.deps.wake();
			if (context.state !== 'running') await Promise.race([context.resume().catch(() => undefined), pause(1500)]);
			if (context.state !== 'running') throw new Error(`audio is not on yet: click once in ${this.deps.clickWhere}, then press Render again`);
			tap = outputTap();
			if (!tap) throw new Error('the audio output is not there');
			this.speakersOff(context, tap);
			await this.playThrough(context, cycles);
		} catch (error) {
			if (this.takes.recording()) this.takes.stop(false);
			this.deps.failed('render', String((error as Error)?.message ?? error));
		} finally {
			this.renderingNow = false;
			setMidiMuted(false);
			try {
				if (!reattachLimiter()) tap?.connect(context.destination);
			} catch {
				// The context went away meanwhile: nothing to connect.
			}
		}
	}

	/** The tap feeds the destination, or the limiter when LIM is on: disconnecting from the destination alone threw then. */
	private speakersOff(context: AudioContext, tap: AudioNode): void {
		this.renderingNow = true;
		try {
			tap.disconnect(context.destination);
		} catch {
			// Not connected there: the limiter has it, and detachLimiter takes it off.
		}
		detachLimiter(tap);
		setMidiMuted(true);
	}

	private async playThrough(context: AudioContext, cycles: number): Promise<void> {
		const { deps, takes } = this;
		const cps = deps.scheduler()?.cps ?? 0.5;
		const rate = context.sampleRate;
		const seconds = cycles / cps;
		deps.log('info', `render: ${cycles} cycles at ${(cps * 240).toFixed(1)} BPM, ${seconds.toFixed(1)} s, in real time with the speakers off`);
		await takes.ready();
		takes.start();
		await deps.play();
		const scheduler = deps.scheduler();
		if (!scheduler?.started) throw new Error('the song did not start: see the error in the editor');
		this.cut = false;
		// Nothing past the song's length plays: stopped at the end, the scheduler had already queued the first notes of
		// the next round, and they were in the tail (measured with an 8-bar song).
		const kept = scheduler.pattern?.filterHaps?.((hap) => (hap.whole?.begin.valueOf() ?? 0) < cycles);
		if (kept) scheduler.setPattern(kept);
		const from = Math.max(0, takes.frames() - Math.round(RENDER_PREROLL * rate));
		const count = Math.round((seconds + RENDER_TAIL + RENDER_PREROLL) * rate);
		// The song stops at its length, so it does not start again; the tail goes on recording what still sounds.
		const songEnd = from + Math.round((seconds + RENDER_PREROLL) * rate);
		let lastLog = 0;
		while (takes.frames() < songEnd) {
			if (this.cut || !deps.scheduler()?.started) throw new Error('stopped before the end');
			const done = (takes.frames() - from) / (songEnd - from);
			if (done - lastLog >= 0.1) {
				lastLog = done;
				deps.log('info', `render: ${Math.round(done * 100)}%`);
			}
			await pause(100);
		}
		deps.stop();
		while (takes.frames() < from + count) await pause(100);
		await deps.done('render', takes, { from, count, seconds });
	}
}
