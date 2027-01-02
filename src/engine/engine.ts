// The engine without an editor: upstream's `repl` from @strudel/core with superdough's output, set up as the song's
// webview sets up its own (src/webview/engineScope.ts, songSounds.ts), minus what belongs to VS Code.
import * as strudelCore from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import * as strudelWebaudio from '@strudel/webaudio';
import type { AudioMeasurement } from '../shared/audioReport';
import type { EngineClock } from '../shared/engineEvents';
import type { EngineAudio, EngineSounds, PlayResult } from '../shared/engineControl';
import type { FromPage, ToPage } from '../shared/engineRelay';
import type { AudioTakes } from '../webview/audioTakes';
import { AudioProbe, type ProbeScheduler } from '../webview/audioProbe';
import type { AudioOutput } from '../webview/audioOutput';
import { playNote, prebakeEngine } from '../webview/engineScope';
import { initLimiter } from '../webview/limiter';
import { clapTransport, SongPlugins } from '../webview/plugins/songPlugins';
import { withMidiIn } from '../webview/midi';
import { SongSounds } from '../webview/songSounds';
import type { PageClockOptions } from '../shared/pageTiming';
import type { PageQuestion } from '../shared/engineControl';
import type { EvalTiming } from '../shared/quantize';
import type { TakeInfo, TakeKind } from '../shared/takeAssembly';
import type { TakeScheduler } from '../webview/songTakes';
import { PageAudio } from './pageAudio';
import { PageClock } from './pageClock';
import { type MicrophoneScheduler, pageMicrophone } from './pageMicrophone';
import { PageTakes } from './pageTakes';
import { pageScope } from './pageScope';
import { type ControlledScheduler, SongControls } from './songControls';
import { Sliders, Stage, type StageOptions } from './stage';

const REPL_ID = 'strdltn';
/** Each batch for a plugin's window is a POST from the thread that runs the scheduler: ten a second, as the meters. */
const PLUGIN_BATCH_MS = 100;

/** The part of upstream's repl this page calls. */
interface Repl {
	scheduler: ProbeScheduler & { now(): number; pattern: { queryArc(begin: number, end: number): never[] } };
	evaluate(code: string): Promise<unknown>;
	stop(): void;
}

export interface EngineHooks {
	warn(message: string): void;
	changed(): void;
	/** The song started or stopped. */
	toggled(started: boolean): void;
	/** An evaluation went well. */
	evaluated(): void;
	/** A message for the views, as the song's webview would send it (src/shared/engineRelay.ts). */
	post(message: FromPage): Promise<unknown>;
	/** The host's cached folder of a remote base (the webview's `cacheFiles`), or undefined. */
	cachedFolder(base: string, files: string[]): Promise<string | undefined>;
	/** A firmware's screen frame, for a panel of the Devices view. */
	frame(key: string, px: Uint8Array, values: number[]): void;
	ask(question: PageQuestion): Promise<unknown>;
	/** A take's file, a part at a time, then what it is (src/shared/takeAssembly.ts); true when the host took it. */
	takePart(take: number, part: number, bytes: Uint8Array): Promise<boolean>;
	takeDone(take: number, info: TakeInfo): Promise<boolean>;
	takeFailed(take: number, kind: TakeKind, error: string): void;
}

export class Engine {
	readonly stage: Stage;
	private readonly sliders = new Sliders();
	private readonly sounds: SongSounds;
	private readonly repl: Repl;
	private readonly probe: AudioProbe;
	private readonly controls: SongControls;
	private readonly time: PageClock;
	private readonly sound: PageAudio;
	private readonly plugins: SongPlugins;
	private readonly microphone: AudioTakes;
	/** Record and Render of the song that plays here. */
	readonly takes: PageTakes;
	/** The code that plays: the last evaluation that went well. */
	private code = '';
	readonly prebaked: Promise<void>;
	evaluations = 0;
	error: string | undefined;

	constructor(
		stage: StageOptions,
		hooks: EngineHooks,
		timing: PageClockOptions,
		private readonly output: AudioOutput,
	) {
		this.time = new PageClock(() => strudelWebaudio.getAudioContext(), timing);
		this.stage = new Stage(REPL_ID, stage, { warn: hooks.warn, context: () => strudelWebaudio.getAudioContext(), slowMeters: (factor) => this.sound.meters.slow(factor), note: (line) => hooks.post({ type: 'log', level: 'warn', message: line }), scheduler: () => this.repl?.scheduler });
		this.sounds = new SongSounds((level, message) => (level === 'warn' ? hooks.warn(message) : console.info(message)), hooks.cachedFolder);
		this.sound = new PageAudio({ clock: () => this.firmwareClock(), post: hooks.post, frame: hooks.frame, ask: hooks.ask, warn: hooks.warn, meterMs: stage.meterMs });
		this.prebaked = this.prebake();
		this.controls = new SongControls({ scheduler: () => this.repl?.scheduler as unknown as ControlledScheduler | undefined, code: () => this.code, post: hooks.post, sliders: this.sliders, moved: () => hooks.evaluated(), warn: hooks.warn, audio: (message) => this.sound.handle(message), plugins: (message) => this.plugins.message(message), take: ({ ask }) => this.microphone.handle(ask) });
		this.microphone = pageMicrophone({ scheduler: () => this.repl?.scheduler as unknown as MicrophoneScheduler | undefined, play: () => this.play(this.code), sections: () => this.controls.sections, post: hooks.post, warn: hooks.warn });
		this.plugins = this.masterPlugins(hooks);
		this.takes = this.pageTakes(hooks);
		this.repl = (strudelCore.repl as (options: Record<string, unknown>) => Repl)({
			id: REPL_ID,
			defaultOutput: this.sound.meters.output(playNote),
			getTime: this.time.getTime,
			...this.time.timers,
			transpiler: withMidiIn(transpiler),
			onToggle: (started: boolean) => {
				this.stage.toggled(started, this.repl.scheduler);
				if (started) this.controls.sync();
				else {
					this.controls.stopped();
					this.takes.stopped();
					this.microphone.stopped();
				}
				this.sound.toggled(started);
				this.plugins.transportChanged();
				hooks.toggled(started);
				hooks.changed();
			},
			beforeEval: async ({ code }: { code: string }) => {
				await this.prebaked;
				this.stage.beforeEval();
				this.controls.beforeEval(code);
			},
			afterEval: ({ pattern, code, meta }: { pattern: { getPainters(): unknown[] }; code: string; meta?: { miniLocations?: [number, number][] } }) => {
				this.evaluations++;
				this.sound.evaluated(code);
				this.error = undefined;
				this.stage.afterEval(pattern, this.repl.scheduler, code, meta?.miniLocations ?? []);
				this.controls.evaluated();
				this.plugins.transportChanged();
				hooks.evaluated();
			},
			onEvalError: (error: Error) => {
				this.error = String(error?.message ?? error);
				this.stage.evalFailed();
				hooks.warn(`eval: ${this.error}`);
			},
		});
		// The tempo only counts without a scheduler, which there always is once a song was evaluated.
		this.probe = new AudioProbe({ scheduler: () => this.repl.scheduler, context: () => strudelWebaudio.getAudioContext(), cps: 0.5, latencyHint: () => output.label() });
	}

	/** Record and Render here; while a render plays with the speakers off, the limiter stays out (src/webview/limiter.ts). */
	private pageTakes(hooks: EngineHooks): PageTakes {
		const takes = new PageTakes({
			scheduler: () => this.repl?.scheduler as unknown as TakeScheduler | undefined,
			code: () => this.code,
			play: (code) => this.play(code),
			stop: () => this.stop(),
			warn: hooks.warn,
			part: hooks.takePart,
			done: hooks.takeDone,
			failed: hooks.takeFailed,
		});
		initLimiter(() => takes.rendering);
		return takes;
	}

	private masterPlugins(hooks: EngineHooks): SongPlugins {
		return new SongPlugins({
			context: () => strudelWebaudio.getAudioContext(),
			post: hooks.post,
			transport: () => clapTransport(this.repl && { started: this.started, cps: this.cps, now: () => Number(this.repl.scheduler.now()) }, this.takes.recording, this.takes.rendering),
			// The context of this page never rests, and it runs since the play that brought the song here.
			wake: () => undefined,
			log: (level, message) => (level === 'warn' ? hooks.warn(message) : console.info(message)),
			here: () => true,
			batchMs: PLUGIN_BATCH_MS,
		});
	}

	private async prebake(): Promise<void> {
		const scope = { ...pageScope, firmware: this.sound.firmwareScope, initHydra: this.stage.initHydra, sliderWithID: this.sliders.sliderWithID };
		await prebakeEngine(this.sounds, { modules: [], scope });
		await this.sounds.loadDefaultSoundsCapped();
	}

	/** The workspace's samples and the song's packs, as the song's webview has them. */
	async setSounds(sounds: EngineSounds): Promise<void> {
		await this.prebaked;
		await this.sounds.loadLocal(sounds.samples);
		await this.sounds.loadPacks(sounds.packs);
		this.sound.setSounds(sounds);
	}

	/** Evaluates `code` and starts the scheduler; `at: 'now'` (an edit from a view) does not wait for the quantization. The result says whether the evaluation went well. */
	async play(code: string, at?: EvalTiming): Promise<PlayResult> {
		this.controls.next(at);
		await this.repl.evaluate(code);
		if (this.error) return { ok: false, error: this.error };
		this.code = code;
		return { ok: true };
	}

	/** A message of the song's webview that changes the playing song here too. */
	relay(message: ToPage): Promise<unknown> | unknown {
		return this.controls.handle(message);
	}

	stop(): void {
		this.probe.stop();
		this.sound.stop();
		this.repl.stop();
	}

	/** Where a firmware's own sequencer is: the scheduler's cycle, as in the song's webview. */
	private firmwareClock(): { cycle: number; cps: number; playing: boolean } {
		const scheduler = this.repl?.scheduler;
		// During a render the song plays from cycle 0 and its tail rings on after the stop: a firmware is told so.
		const playing = !!scheduler?.started || this.takes.rendering;
		return { cycle: playing ? Number(scheduler.now()) : 0, cps: Number(scheduler?.cps ?? 0.5), playing };
	}

	measure(bars: number): Promise<AudioMeasurement> {
		return this.probe.measure(bars);
	}

	get started(): boolean {
		return !!this.repl.scheduler.started;
	}

	get cycle(): number {
		// What is heard: the scheduler's clock runs `lead` ahead of it.
		return this.started ? Number(this.repl.scheduler.now()) - this.time.options.lead * this.cps : 0;
	}

	/** Where the song is now, by the wall clock every process shares; undefined while stopped. */
	clock(): EngineClock | undefined {
		if (!this.started) return undefined;
		const cycle = this.cycle;
		const cps = this.cps;
		if (!Number.isFinite(cycle) || cps <= 0) return undefined;
		const lands = this.controls.landsAt(cycle);
		return { cycle, cps, at: Date.now(), ...(lands === undefined ? {} : { lands }) };
	}

	get cps(): number {
		return Number(this.repl.scheduler.cps);
	}

	/** What the page's song controls did last, by kind. */
	get moves(): Record<string, unknown> {
		return this.controls.seen;
	}

	audio(): EngineAudio {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		const stats = (context as AudioContext & { playbackStats?: { underrunEvents?: number } }).playbackStats;
		const underruns = typeof stats?.underrunEvents === 'number' ? { underruns: stats.underrunEvents, playedS: context.currentTime } : {};
		return { state: context.state, sampleRate: context.sampleRate, baseLatency: context.baseLatency ?? null, outputLatency: context.outputLatency ?? null, latencyHint: this.output.label(), ...underruns };
	}
}
