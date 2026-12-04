// The engine without an editor: upstream's `repl` from @strudel/core with superdough's output, the transpiler, and
// the scope our song webview gives a song (src/webview/main.ts, `prebake`), minus what belongs to VS Code.
import * as strudelCore from '@strudel/core';
import * as strudelDraw from '@strudel/draw';
import * as strudelHydra from '@strudel/hydra';
import * as strudelMidi from '@strudel/midi';
import * as strudelMini from '@strudel/mini';
import * as strudelSoundfonts from '@strudel/soundfonts';
import * as strudelTonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import * as strudelWebaudio from '@strudel/webaudio';
import type { AudioMeasurement } from '../../../src/shared/audioReport';
import { wrapDuckTargets } from '../../../src/shared/duckTargets';
import type { EngineAudio } from '../../../src/shared/engineControl';
import { AudioProbe, type ProbeScheduler } from '../../../src/webview/audioProbe';
import { schedulerTimers } from '../../../src/webview/schedulerTick';
import { loadDefaultSounds, resolveGithubPack, songSamples } from './sounds';
import { Sliders, Stage, type StageOptions } from './stage';

const REPL_ID = 'strdltn';
/** The first play waits this long at most for the default packs, so that a page without network still starts. */
const DEFAULT_SOUNDS_WAIT_MS = 6000;

/** The part of upstream's repl this page calls. */
interface Repl {
	scheduler: ProbeScheduler & { now(): number; pattern: { queryArc(begin: number, end: number): never[] } };
	evaluate(code: string): Promise<unknown>;
	stop(): void;
}

export interface PlayResult {
	ok: boolean;
	error?: string;
}

export class Engine {
	readonly stage: Stage;
	private readonly sliders = new Sliders();
	private readonly repl: Repl;
	private readonly probe: AudioProbe;
	readonly prebaked: Promise<void>;
	evaluations = 0;
	error: string | undefined;

	constructor(
		stage: StageOptions,
		private readonly warn: (message: string) => void,
		private readonly changed: () => void,
	) {
		this.stage = new Stage(REPL_ID, stage, warn, () => strudelWebaudio.getAudioContext());
		this.prebaked = this.prebake();
		this.repl = (strudelCore.repl as (options: Record<string, unknown>) => Repl)({
			id: REPL_ID,
			// As in the song webview: a duck of an orbit that has not played yet would log an error on every note.
			defaultOutput: (hap: unknown, deadline: number, duration: number, cps: number, t: number) => {
				wrapDuckTargets(strudelWebaudio.getSuperdoughAudioController());
				return strudelWebaudio.webaudioOutput(hap, deadline, duration, cps, t);
			},
			getTime: () => strudelWebaudio.getAudioContext().currentTime,
			...schedulerTimers,
			transpiler,
			onToggle: (started: boolean) => {
				this.stage.toggled(started, this.repl.scheduler);
				this.changed();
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
				warn(`eval: ${this.error}`);
			},
		});
		// The tempo only counts without a scheduler, which there always is once a song was evaluated.
		this.probe = new AudioProbe({ scheduler: () => this.repl.scheduler, context: () => strudelWebaudio.getAudioContext(), cps: 0.5 });
	}

	private async prebake(): Promise<void> {
		strudelWebaudio.initAudioOnFirstClick();
		await Promise.all([
			strudelCore.evalScope(
				strudelCore,
				strudelDraw,
				strudelMini,
				strudelTonal,
				strudelWebaudio,
				strudelHydra,
				strudelSoundfonts,
				strudelMidi,
				// Last, so that these replace upstream's of the same name in the song's scope.
				{ samples: songSamples(this.warn), initHydra: this.stage.initHydra, sliderWithID: this.sliders.sliderWithID },
			),
			strudelWebaudio.registerSynthSounds(),
			strudelWebaudio.registerZZFXSounds(),
			strudelSoundfonts.registerSoundfonts(),
		]);
		strudelWebaudio.registerSamplesPrefix('github:', resolveGithubPack);
		await Promise.race([loadDefaultSounds(this.warn), new Promise((resolve) => setTimeout(resolve, DEFAULT_SOUNDS_WAIT_MS))]);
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
