// The engine page: a top-level page with the Strudel engine and the stage, driven by its server
// (standalone/engine/server.mjs). `?visuals=0` keeps Hydra and the painters from drawing. They draw at most 30 frames a
// second (`?fps=60` or `?fps=15` for another cap) and slow down to 15 when the sound underruns (`?adapt=0` does not).
import { type EngineCommand, type EngineState, keepLast } from '../../../src/shared/engineControl';
import { AudioStart } from './audioStart';
import { Control } from './control';
import { Engine, type PlayResult } from './engine';
import { Midi } from './midiPorts';

const MAX_WARNINGS = 30;
const MAX_FAILED_FILES = 30;

class EnginePage {
	private readonly warnings: string[] = [];
	private readonly failedFiles: { url: string; status: number }[] = [];
	private readonly params = new URLSearchParams(location.search);
	private readonly visuals = this.params.get('visuals') !== '0';
	private booted = false;
	private readonly engine: Engine;
	private readonly midi: Midi;
	private readonly audio: AudioStart;
	private readonly control: Control;

	constructor() {
		this.watchErrors();
		const changed = () => this.control?.reportState();
		this.engine = new Engine({ shown: this.visuals, fps: Number(this.params.get('fps') ?? 30), adapt: this.params.get('adapt') !== '0' }, this.warn, changed);
		this.midi = new Midi(changed);
		this.audio = new AudioStart(document.getElementById('unlock')!, changed);
		this.control = new Control((command) => this.handle(command), () => this.state(), this.warn);
		void this.midi.enable();
		void this.engine.prebaked.then(() => {
			this.booted = true;
			this.control.reportState();
		});
	}

	private readonly warn = (message: string): void => {
		console.warn(message);
		keepLast(this.warnings, message, MAX_WARNINGS);
	};

	private async handle(command: EngineCommand): Promise<unknown> {
		switch (command.type) {
			case 'play':
				return this.play(command.code);
			case 'stop':
				this.engine.stop();
				return { ok: true };
			case 'state':
				return this.state();
			case 'measure':
				return this.engine.measure(command.bars);
		}
	}

	private async play(code: string): Promise<PlayResult & { needsClick?: boolean }> {
		await this.engine.prebaked;
		let result: PlayResult = { ok: false };
		const ran = await this.audio.run(async () => {
			result = await this.engine.play(code);
		});
		return ran ? result : { ok: false, needsClick: true, error: 'the sound waits for a click in the engine page' };
	}

	private state(): EngineState {
		const engine = this.engine;
		return {
			booted: this.booted,
			started: engine.started,
			cycle: engine.cycle,
			cps: engine.cps,
			...(engine.error ? { error: engine.error } : {}),
			evaluations: engine.evaluations,
			needsClick: this.audio.needsClick,
			visuals: this.visuals,
			stage: engine.stage.budget,
			audio: engine.audio(),
			midi: this.midi.ports(),
			failedFiles: [...this.failedFiles],
			warnings: [...this.warnings],
		};
	}

	/** Upstream's logger, uncaught errors, and every fetched file that answered with an error (a sample that 404s). */
	private watchErrors(): void {
		document.addEventListener('strudel.log', (event) => {
			const detail = (event as CustomEvent<{ message?: unknown; type?: unknown }>).detail;
			if (detail?.type === 'error' || detail?.type === 'warning') this.warn(`strudel: ${String(detail.message)}`);
		});
		window.addEventListener('error', (event) => this.warn(`error: ${event.message}`));
		window.addEventListener('unhandledrejection', (event) => this.warn(`unhandled: ${String((event.reason as Error)?.message ?? event.reason)}`));
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
				const status = entry.responseStatus;
				if (status >= 400 && this.failedFiles.length < MAX_FAILED_FILES) this.failedFiles.push({ url: entry.name, status });
			}
		}).observe({ type: 'resource', buffered: true });
	}
}

new EnginePage();
