// `strdltn: Performance check` (also `strdltn.linuxPerformance`, its name before it covered every OS): gathers what
// decides whether a song plays without breaking up and shows it as rows with a mark (src/shared/performanceCheck.ts),
// in a modal with Copy and, on Linux, the action buttons of src/desktop/linuxPerformance.ts. The same rows are the
// "performance check" block of Diagnostics.
import { desktop } from '#desktop';
import { actions, desk, type Disposable, machine, notices, settings } from '#host';
import { pagePerf } from '../shared/diagnostics';
import { enginePerf, type EngineState } from '../shared/engineControl';
import { latencyLabel, latencyOf, LATENCY_SETTING } from '../shared/latency';
import type { LinuxAdvice, LinuxFacts } from '../shared/linuxAdvice';
import { type CheckFacts, checkLines, type CheckRow, checkRows, checkSummary, checkText } from '../shared/performanceCheck';
import { songFacts } from './diagnostics';
import { viewsInSight } from './measureAudio';
import type { Parts } from './parts';

/** The check without its dialog: what the integration test reads. */
export interface CheckReport {
	facts: CheckFacts;
	rows: CheckRow[];
	text: string;
}

interface Checked {
	facts: CheckFacts;
	rows: CheckRow[];
	advice?: LinuxAdvice;
}

export class PerformanceCheck {
	constructor(private readonly p: Parts) {}

	/** `{ show: false }` returns the report without the dialog. */
	commands(): Disposable[] {
		const command = (options?: { show?: boolean }) => (options?.show === false ? this.report() : this.show());
		return [actions.register('strdltn.performanceCheck', command), actions.register('strdltn.linuxPerformance', command)];
	}

	async report(): Promise<CheckReport> {
		const { facts, rows } = await this.check();
		return { facts, rows, text: await this.text(facts, rows) };
	}

	/** The modal: the rows, then Copy and the Linux buttons that apply. */
	async show(): Promise<void> {
		const { facts, rows, advice } = await this.check();
		const lines = checkLines(rows);
		for (const line of lines) this.p.output.line(line);
		const linux = advice && this.p.linux;
		const notes = linux ? linux.buttonLines(advice) : [];
		const detail = [...lines, ...(notes.length ? ['', ...notes] : [])].join('\n');
		const chosen = await notices.confirm({ text: checkSummary(rows), detail }, 'Copy', ...(linux ? linux.buttons(advice) : []));
		if (chosen === 'Copy') return this.copyText(await this.text(facts, rows));
		if (linux) await linux.choose(advice, chosen);
	}

	/** Copy without the dialog: the notification after the first play offers it. */
	async copy(): Promise<void> {
		const { facts, rows } = await this.check();
		await this.copyText(await this.text(facts, rows));
	}

	/** The "performance check" block of Diagnostics, after its engine threads block. */
	async lines(): Promise<string[]> {
		const { rows } = await this.check();
		return ['performance check:', ...checkLines(rows).map((line) => `  ${line}`), ...(this.p.linux?.appliedLines() ?? []).map((line) => `  ${line}`)];
	}

	private async check(): Promise<Checked> {
		const linux = this.p.linux ? await this.p.linux.gather() : undefined;
		const facts = await this.facts(linux?.facts);
		return { facts, rows: checkRows(facts), ...(linux ? { advice: linux.advice } : {}) };
	}

	/** The copied text: the rows, then the engine threads block of Diagnostics and the changes not undone. */
	private async text(facts: CheckFacts, rows: readonly CheckRow[]): Promise<string> {
		return checkText(facts, rows, [...(await this.p.audioThread.report()), ...(this.p.linux?.appliedLines() ?? [])]);
	}

	private async copyText(text: string): Promise<void> {
		await desk.copy(text);
		void notices.tell('strdltn: the performance check is on the clipboard.');
	}

	private async facts(linux: LinuxFacts | undefined): Promise<CheckFacts> {
		const page = await this.page();
		const browser = this.p.remoteEngine.active;
		const pageThread = browser ? await this.p.audioThread.pageThread() : undefined;
		return {
			identity: this.p.identity,
			at: new Date().toISOString(),
			app: desk.about.app,
			vscode: desk.about.version,
			electron: machine.versions.electron,
			chrome: machine.versions.chrome,
			platform: machine.system,
			arch: machine.arch,
			os: linux?.distro.name ?? machine.name,
			kernel: { release: machine.release, ...(linux ? { realtime: linux.kernel.realtime } : {}) },
			cpu: linux?.cpu ?? machine.cpu,
			power: linux ? linux.power : await desktop?.windowsPlan(this.p.output),
			threads: this.p.audioThread.status(),
			...(linux ? { linux } : {}),
			exe: machine.program,
			engine: { host: browser ? 'browser' : 'webview', latency: latencyLabel(latencyOf(settings.get(LATENCY_SETTING))), ...(page ? { page } : {}), ...(pageThread ? { pageThread } : {}) },
			views: viewsInSight(this.p),
		};
	}

	/** The latencies and underruns of the song that plays: from the engine page's state, or its webview's Diagnostics lines. */
	private async page(): Promise<CheckFacts['engine']['page']> {
		const remote = this.p.remoteEngine;
		if (remote.active) {
			const playing = remote.playing;
			const state = playing && ((await remote.page.state()) as EngineState | undefined);
			return state ? { song: playing.name, ...enginePerf(state.audio) } : undefined;
		}
		const session = this.p.sessions.playingElsewhere();
		if (!session?.ready) return undefined;
		const [song] = await songFacts([session]);
		return song && { song: song.file, ...pagePerf(song.page) };
	}
}
