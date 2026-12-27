// The engine page: a top-level page that plays the song, served by the extension host (src/extension/engineServer.ts)
// and opened in VS Code's integrated browser. A webview is an iframe, and Chromium gives the audio thread real-time
// priority only in a top-level page. The page is also the stage: Hydra and the painters draw on it while it is in
// sight. `?visuals=0` keeps them from drawing; they draw at most 30 frames a second (`?fps=60` or `?fps=15` for
// another cap) and step down to 5, the meters with them, when the sound underruns or the scheduler drops slots
// (`?adapt=0` does neither, `?drops=0` only for underruns). `?meters=50` sends the Faders' frames every 50 ms instead
// of 100, `?meters=0` reads no meters: for a measurement.
import { type EngineCommand, type EngineState, keepLast } from '../shared/engineControl';
import { AudioStart } from './audioStart';
import { ClockReport } from './clockReport';
import { latencyOf } from '../shared/latency';
import type { EvalTiming } from '../shared/quantize';
import { timingFrom } from '../shared/pageTiming';
import { AudioOutput } from '../webview/audioOutput';
import { Control } from './control';
import { Engine } from './engine';
import { StageCode } from './stageCode';
import './engine.css';

const MAX_WARNINGS = 30;
const MAX_FAILED_FILES = 30;

class EnginePage {
	private readonly warnings: string[] = [];
	private readonly failedFiles: { url: string; status: number }[] = [];
	private readonly params = new URLSearchParams(location.search);
	private readonly visuals = this.params.get('visuals') !== '0';
	private readonly status = document.getElementById('status');
	private booted = false;
	/** How often the page went in and out of sight: VS Code shows a hidden browser view for a moment to take its picture. */
	private visibilityChanges = 0;
	private readonly engine: Engine;
	private readonly audio: AudioStart;
	private readonly control: Control;
	private readonly clock: ClockReport;
	private readonly output = new AudioOutput();
	private readonly code: StageCode;

	constructor() {
		// Before anything asks superdough for a context: `?latency=` is `strdltn.engine.latency` when the page was opened.
		this.output.open(latencyOf(this.params.get('latency')));
		this.watchErrors();
		document.addEventListener('visibilitychange', () => this.visibilityChanges++);
		const changed = () => this.changed();
		this.code = new StageCode(document.getElementById('code')!, { toggle: (on) => this.control.reportPost({ type: 'showCode', on }) });
		const stage = { shown: this.visuals, fps: Number(this.params.get('fps') ?? 30), adapt: this.params.get('adapt') !== '0', drops: this.params.get('drops') !== '0', code: this.code, meterMs: this.params.has('meters') ? Number(this.params.get('meters')) : undefined };
		this.clock = new ClockReport(
			() => this.engine.clock(),
			(clock) => this.control.reportClock(clock),
		);
		this.engine = new Engine(stage, { warn: this.warn, changed, toggled: (started) => this.clock.toggled(started), evaluated: () => this.clock.now(), post: (message) => this.control.reportPost(message), cachedFolder: (base, files) => this.cachedFolder(base, files), frame: (key, px, values) => this.control.reportFrame(key, px, values), ask: (question) => this.control.ask(question), takePart: (take, part, bytes) => this.control.takePart(take, part, bytes), takeDone: (take, info) => this.control.takeDone(take, info), takeFailed: (take, kind, error) => this.control.reportTakeFailed(take, kind, error) }, timingFrom(this.params), this.output);
		this.audio = new AudioStart(document.getElementById('unlock')!, changed);
		this.control = new Control({ handle: (command) => this.handle(command), state: () => this.state(), lost: () => this.lost(), warn: this.warn });
		void this.engine.prebaked.then(() => {
			this.booted = true;
			changed();
		});
	}

	private readonly warn = (message: string): void => {
		console.warn(message);
		keepLast(this.warnings, message, MAX_WARNINGS);
	};

	private changed(): void {
		this.control?.reportState();
		if (this.status) this.status.textContent = this.engine?.started ? `playing, cycle ${Math.floor(this.engine.cycle)}` : this.booted ? 'ready' : 'loading sounds';
	}

	private async handle(command: EngineCommand): Promise<unknown> {
		switch (command.type) {
			case 'play':
				return this.play(command.code, command.at);
			case 'stop':
				this.engine.stop();
				return { ok: true };
			case 'state':
				return this.state();
			case 'ping':
				return { ok: true, at: Date.now() };
			case 'measure':
				return this.engine.measure(command.bars);
			case 'relay':
				return (await this.engine.relay(command.message)) ?? { ok: true };
			case 'sounds':
				await this.engine.setSounds(command);
				return { ok: true };
			case 'code':
				this.code.show(command.view);
				return { ok: true };
			case 'record':
				return this.engine.takes.record(command.take, command.on);
			case 'render':
				return this.engine.takes.render(command.take, command.code, command.cycles);
		}
	}

	private async play(code: string, at?: EvalTiming): Promise<unknown> {
		await this.engine.prebaked;
		let result: unknown = { ok: false };
		const ran = await this.audio.run(async () => {
			result = await this.engine.play(code, at);
		});
		return ran ? result : { ok: false, needsClick: true, error: 'the sound waits for a click in the engine page' };
	}

	/** Nothing drives the page any more: a song must not play on with no way to stop it. */
	private lost(): void {
		if (this.engine.started) this.engine.stop();
	}

	private async cachedFolder(base: string, files: string[]): Promise<string | undefined> {
		const answer = await this.control.ask({ type: 'cacheFiles', base, files });
		const folder = answer && typeof answer === 'object' && 'base' in answer ? answer.base : undefined;
		return typeof folder === 'string' ? folder : undefined;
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
			moves: engine.moves,
			visibilityChanges: this.visibilityChanges,
			visibility: document.visibilityState,
			code: this.code.state,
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
