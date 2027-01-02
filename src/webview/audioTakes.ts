// Takes of an input (a microphone, a sound card) recorded into a scene of the song that plays, in the page where it
// sounds: the song's clock and the input are on one audio context there. The host asks for a take and gets its file
// (src/extension/audioTakes.ts). The input opens with the tap that asks for a take and closes with the take; a sign
// stands over the page as long as it is open. Its sound goes to no speaker and leaves the page only as the take.
import { bridgeBars, type FromTake, type TakeClock, type TakePhase, takeBars, timeOfCycle, type ToTake } from '../shared/audioTake';
import type { InputProblem, InputRecording, SoundInput } from '../shared/inputTake';
import { delaySound, soundDelay } from '../shared/soundDelay';
import { barsOfTake, cutTake, MAX_TAKE_SECONDS, type TakeSpan, takeEnd } from '../shared/takeCut';
import { wavOf } from '../shared/wav';
import { MicSign } from './micSign';
import type { SectionLaunch } from './sectionLaunch';
import { openSoundInput } from './soundInput';
import { countIn, TakeAgain } from './takeSounds';

export interface TakeScheduler extends TakeClock {
	started?: boolean;
	lastEnd: unknown;
}

export interface AudioTakesDeps {
	context(): AudioContext;
	scheduler(): TakeScheduler | undefined;
	/** Evaluates the song and starts it. */
	play(): Promise<void>;
	/** Runs `action` once the audio runs, which may need a click first. */
	withAudio(action: () => unknown): Promise<void>;
	sections(): Pick<SectionLaunch, 'launch' | 'launchForTake'>;
	/** Where the song's mix comes together. */
	output(): AudioNode | undefined;
	post(message: FromTake): void;
	log(level: 'info' | 'warn', message: string): void;
}

/** One take, from the tap to its file. */
interface Run {
	/** Stop was pressed: the take ends at the next bar line. */
	stop?: boolean;
	/** Nothing is kept. */
	cancelled?: boolean;
	/** The song stopped at this time: the bars that were whole are kept. */
	cut?: number;
}

/** The song starts within this, or there is no take. */
const START_WAIT_MS = 10000;
const LOOK_MS = 30;
/** How often the views hear of the bar and the level. */
const TELL_MS = 100;
/** The take starts to sound again from what is in this long before its end. */
const HEAD_SECONDS = 0.3;
/** The test sound of a delay is listened for this long. */
const DELAY_SECONDS = 1;
const DELAY_LEVEL = 0.5;
const BEATS = 4;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Why an input did not open, for the user. */
function problemWords({ problem, message }: InputProblem): string {
	if (problem === 'refused') return 'The microphone is not allowed here. Allow it for this page in the browser, then try again';
	return problem === 'none' ? 'There is no microphone' : `The microphone did not open: ${message}`;
}

export class AudioTakes {
	private run: Run | undefined;
	private again: TakeAgain | undefined;
	private peak = 0;
	private told = 0;
	private readonly deps: AudioTakesDeps;
	private readonly sign = new MicSign(() => this.handle({ do: 'cancel' }));

	constructor(deps: AudioTakesDeps) {
		this.deps = deps;
	}

	/** An input is open or about to be: the audio has to go on. */
	get on(): boolean {
		return !!this.run;
	}

	handle(message: ToTake): void {
		if (message.do === 'stop' && this.run) this.run.stop = true;
		else if (message.do === 'cancel' && this.run) this.run.cancelled = true;
		else if (message.do === 'start') void this.deps.withAudio(() => this.during(message.input, (input, run) => this.take(message, input, run)));
		else if (message.do === 'delay') void this.deps.withAudio(() => this.during(message.input, (input) => this.measure(input, message.input), 'delay'));
	}

	/** The song stopped. */
	stopped(): void {
		this.again?.stop();
		this.again = undefined;
		if (this.run) this.run.cut ??= this.deps.context().currentTime;
	}

	/** Opens the input for `work` and closes it after, whatever happens. */
	private async during(deviceId: string | undefined, work: (input: SoundInput, run: Run) => Promise<string | undefined>, phase: TakePhase = 'asking'): Promise<void> {
		if (this.run) return;
		const run: Run = (this.run = {});
		const { deps } = this;
		let input: SoundInput | undefined;
		let problem: string | undefined;
		try {
			this.tell(phase, 1);
			const opened = await openSoundInput(deps.context(), { ...(deviceId ? { deviceId } : {}), gone: () => (run.cancelled = true) });
			if ('problem' in opened) problem = problemWords(opened);
			else {
				input = opened;
				this.sign.show(input.name);
				void this.tellInputs();
				if (!run.cancelled) problem = await work(input, run);
			}
		} catch (error) {
			problem = `The take failed: ${error instanceof Error ? error.message : String(error)}`;
		} finally {
			input?.close();
			this.sign.hide();
			this.run = undefined;
			if (problem) deps.log('warn', `take: ${problem}`);
			deps.post({ do: 'off', ...(problem ? { problem } : {}) });
		}
	}

	private async take({ section, bars: wanted, delay: known }: Extract<ToTake, { do: 'start' }>, input: SoundInput, run: Run): Promise<string | undefined> {
		const { deps } = this;
		const fresh = !deps.scheduler()?.started;
		if (fresh && !(await this.startSong(section, run))) return run.cancelled ? undefined : 'The song did not start, so there is nothing to record to';
		const scene = deps.sections().launchForTake(section);
		const cps = deps.scheduler()?.cps;
		if (!scene || !cps) return 'The song has no such scene any more';
		this.peak = 0;
		const recording = input.record((peak) => (this.peak = Math.max(this.peak, peak)));
		const bars = takeBars(Math.min(wanted, Math.floor(MAX_TAKE_SECONDS * cps)), scene.bars);
		const start = await this.untilFirstBar(scene.at, bars, fresh, input, run);
		if (start === undefined) return void recording.drop();
		const span = { start, bars, cps, delay: known ?? input.delay() };
		const done = await this.untilEnd(span, scene.bars, recording, input, run);
		if (!done) return void recording.drop();
		const sound = await recording.end(takeEnd(done));
		input.close();
		const cut = cutTake(sound, done);
		this.again?.whole(cut);
		this.tell('saving', done.bars);
		deps.log('info', `take: ${done.bars} bars, ${(done.delay * 1000).toFixed(0)} ms taken off`);
		deps.post({ do: 'taken', wav: wavOf(cut.left, cut.right, sound.rate), seconds: cut.left.length / sound.rate, bars: done.bars });
		return undefined;
	}

	/** The song plays from the start of the scene: its first bar is the one that counts in. */
	private async startSong(section: number, run: Run): Promise<boolean> {
		const { deps } = this;
		await deps.play();
		const until = Date.now() + START_WAIT_MS;
		while (!deps.scheduler()?.started || !deps.scheduler()?.num_ticks_since_cps_change) {
			if (run.cancelled || Date.now() > until) return false;
			await pause(LOOK_MS);
		}
		run.cut = undefined;
		deps.sections().launch(section, true);
		return true;
	}

	/** When the first bar of the take starts, once it is there. Undefined: cancelled. */
	private async untilFirstBar(at: number, bars: number, clicks: boolean, input: SoundInput, run: Run): Promise<number | undefined> {
		const context = this.deps.context();
		let start: number | undefined;
		let silence: (() => void) | undefined;
		while (start === undefined || context.currentTime < start) {
			if (run.cancelled || run.stop || run.cut !== undefined) {
				silence?.();
				return undefined;
			}
			const scheduler = this.deps.scheduler();
			// After the launch the scheduler counts from another place: what it said before holds.
			if (scheduler && Number(scheduler.lastEnd) < at) start = timeOfCycle(scheduler, at) ?? start;
			const beat = 1 / ((scheduler?.cps ?? 0.5) * BEATS);
			if (clicks && start !== undefined && !silence) silence = countIn(context, Array.from({ length: BEATS }, (_, i) => ({ time: start! - (BEATS - i) * beat, first: !i })));
			this.tellDue('count', bars, start === undefined ? 0 : Math.ceil((start - context.currentTime) / beat), input);
			await pause(LOOK_MS);
		}
		return start;
	}

	/** Until the last bar is over: the take as long as it became. Undefined: nothing is kept. */
	private async untilEnd(span: TakeSpan, scene: number, recording: InputRecording, input: SoundInput, run: Run): Promise<TakeSpan | undefined> {
		const context = this.deps.context();
		const done = { ...span };
		for (;;) {
			const played = (context.currentTime - span.start) * span.cps;
			if (run.cancelled) return undefined;
			if (run.cut !== undefined) {
				done.bars = Math.min(done.bars, Math.floor((run.cut - span.start) * span.cps));
				return done.bars >= 1 ? done : undefined;
			}
			if (run.stop) {
				run.stop = false;
				done.bars = Math.min(done.bars, barsOfTake(played));
			}
			const left = span.start + done.bars / span.cps - context.currentTime;
			if (left < HEAD_SECONDS) break;
			this.tellDue('recording', done.bars, Math.floor(played) + 1, input);
			await pause(LOOK_MS);
		}
		this.playAgain(done, scene, recording);
		return done;
	}

	private playAgain(span: TakeSpan, scene: number, recording: InputRecording): void {
		const { deps } = this;
		const output = deps.output();
		if (!output) return;
		const end = span.start + span.bars / span.cps;
		const again = new TakeAgain(deps.context(), output, end, bridgeBars(span.bars, scene) / span.cps);
		const sound = recording.soFar();
		// Only what is in: the cut fades out where that ends, and the whole take has taken over by then.
		const inBars = Math.min(span.bars, (sound.start + sound.left.length / sound.rate - span.delay - span.start) * span.cps);
		if (inBars > 0) again.begin(cutTake(sound, { ...span, bars: inBars }));
		this.again?.stop();
		this.again = again;
	}

	/** Plays the test sound and finds it in what the input hears. */
	private async measure(input: SoundInput, asked: string | undefined): Promise<string | undefined> {
		const context = this.deps.context();
		const sound = delaySound(context.sampleRate);
		const recording = input.record();
		const source = new AudioBufferSourceNode(context, { buffer: new AudioBuffer({ length: sound.length, sampleRate: context.sampleRate }) });
		source.buffer?.getChannelData(0).set(sound);
		source.connect(new GainNode(context, { gain: DELAY_LEVEL })).connect(context.destination);
		// The input needs a moment before it gives sound.
		const at = context.currentTime + HEAD_SECONDS;
		source.start(at);
		const heard = await recording.end(at + DELAY_SECONDS);
		const from = Math.round((at - heard.start) * heard.rate);
		const seconds = from < 0 ? undefined : soundDelay(sound, heard.left.subarray(from), heard.rate);
		if (seconds === undefined) return 'The test sound was not heard. Turn the speakers up and hold the microphone near them';
		this.deps.post({ do: 'delay', seconds, ...(asked ? { input: asked } : {}) });
		return undefined;
	}

	private async tellInputs(): Promise<void> {
		const devices = await navigator.mediaDevices.enumerateDevices();
		const inputs = devices.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId).map(({ deviceId, label }, i) => ({ id: deviceId, name: label || `Input ${i + 1}` }));
		this.deps.post({ do: 'inputs', inputs });
	}

	private tellDue(phase: TakePhase, bars: number, at: number, input: SoundInput): void {
		if (Date.now() - this.told < TELL_MS) return;
		this.tell(phase, bars, { at, level: this.peak, input: input.name });
		this.peak = 0;
	}

	private tell(phase: TakePhase, bars: number, more: { at?: number; level?: number; input?: string } = {}): void {
		this.told = Date.now();
		this.deps.post({ do: 'progress', progress: { phase, bars, ...more } });
	}
}
