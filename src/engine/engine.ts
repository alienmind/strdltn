// The engine without an editor: upstream's `repl` from @strudel/core with superdough's output, set up as the song's
// webview sets up its own (src/webview/engineScope.ts, songSounds.ts), minus what belongs to VS Code.
import * as strudelCore from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import * as strudelWebaudio from '@strudel/webaudio';
import type { AudioMeasurement } from '../shared/audioReport';
import type { EngineAudio, EngineSounds, PlayResult } from '../shared/engineControl';
import { transpileWithMidiIn } from '../shared/midiIn';
import { AudioProbe, type ProbeScheduler } from '../webview/audioProbe';
import { playNote, prebakeEngine } from '../webview/engineScope';
import { schedulerTimers } from '../webview/schedulerTick';
import { SongSounds } from '../webview/songSounds';
import { KEYS, pageScope } from './pageScope';
import { Sliders, Stage, type StageOptions } from './stage';

const REPL_ID = 'strdltn';

/** The part of upstream's repl this page calls. */
interface Repl {
	scheduler: ProbeScheduler & { now(): number; pattern: { queryArc(begin: number, end: number): never[] } };
	evaluate(code: string): Promise<unknown>;
	stop(): void;
}

export interface EngineHooks {
	warn(message: string): void;
	changed(): void;
	/** The host's cached folder of a remote base (the webview's `cacheFiles`), or undefined. */
	cachedFolder(base: string, files: string[]): Promise<string | undefined>;
}

export class Engine {
	readonly stage: Stage;
	private readonly sliders = new Sliders();
	private readonly sounds: SongSounds;
	private readonly repl: Repl;
	private readonly probe: AudioProbe;
	private readonly said = new Set<string>();
	readonly prebaked: Promise<void>;
	evaluations = 0;
	error: string | undefined;

	constructor(
		stage: StageOptions,
		private readonly hooks: EngineHooks,
	) {
		this.stage = new Stage(REPL_ID, stage, hooks.warn, () => strudelWebaudio.getAudioContext());
		this.sounds = new SongSounds((level, message) => (level === 'warn' ? hooks.warn(message) : console.info(message)), hooks.cachedFolder);
		this.prebaked = this.prebake();
		this.repl = (strudelCore.repl as (options: Record<string, unknown>) => Repl)({
			id: REPL_ID,
			defaultOutput: playNote,
			getTime: () => strudelWebaudio.getAudioContext().currentTime,
			...schedulerTimers,
			transpiler: transpileWithMidiIn(transpiler, KEYS, () => undefined),
			onToggle: (started: boolean) => {
				this.stage.toggled(started, this.repl.scheduler);
				hooks.changed();
			},
			beforeEval: async () => {
				await this.prebaked;
				this.stage.beforeEval();
			},
			afterEval: ({ pattern }: { pattern: { getPainters(): unknown[] } }) => {
				this.evaluations++;
				this.error = undefined;
				this.stage.afterEval(pattern, this.repl.scheduler);
			},
			onEvalError: (error: Error) => {
				this.error = String(error?.message ?? error);
				this.stage.evalFailed();
				hooks.warn(`eval: ${this.error}`);
			},
		});
		// The tempo only counts without a scheduler, which there always is once a song was evaluated.
		this.probe = new AudioProbe({ scheduler: () => this.repl.scheduler, context: () => strudelWebaudio.getAudioContext(), cps: 0.5 });
	}

	private async prebake(): Promise<void> {
		const warnOnce = (message: string) => {
			if (this.said.has(message)) return;
			this.said.add(message);
			this.hooks.warn(message);
		};
		const scope = { ...pageScope(warnOnce), initHydra: this.stage.initHydra, sliderWithID: this.sliders.sliderWithID };
		await prebakeEngine(this.sounds, { modules: [], scope });
		await this.sounds.loadDefaultSoundsCapped();
	}

	/** The workspace's samples and the song's packs, as the song's webview has them. */
	async setSounds(sounds: EngineSounds): Promise<void> {
		await this.prebaked;
		await this.sounds.loadLocal(sounds.samples);
		await this.sounds.loadPacks(sounds.packs);
	}

	/** Evaluates `code` and starts the scheduler. The result says whether the evaluation went well. */
	async play(code: string): Promise<PlayResult> {
		await this.repl.evaluate(code);
		return this.error ? { ok: false, error: this.error } : { ok: true };
	}

	stop(): void {
		this.probe.stop();
		this.repl.stop();
	}

	measure(bars: number): Promise<AudioMeasurement> {
		return this.probe.measure(bars);
	}

	get started(): boolean {
		return !!this.repl.scheduler.started;
	}

	get cycle(): number {
		return this.started ? Number(this.repl.scheduler.now()) : 0;
	}

	get cps(): number {
		return Number(this.repl.scheduler.cps);
	}

	audio(): EngineAudio {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		return { state: context.state, sampleRate: context.sampleRate, baseLatency: context.baseLatency ?? null, outputLatency: context.outputLatency ?? null };
	}
}
