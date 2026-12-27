// `strdltn: Performance check` (also `strdltn.linuxPerformance`, its name before it covered every OS): gathers what
// decides whether a song plays without breaking up and shows it as rows with a mark (src/shared/performanceCheck.ts),
// in a modal with Copy and, on Linux, the action buttons of src/extension/linuxPerformance.ts. The same rows are the
// "performance check" block of Diagnostics.
import * as os from 'node:os';
import * as vscode from 'vscode';
import { pagePerf } from '../shared/diagnostics';
import { enginePerf, type EngineState } from '../shared/engineControl';
import { latencyLabel, latencyOf, LATENCY_SETTING } from '../shared/latency';
import type { LinuxAdvice, LinuxFacts } from '../shared/linuxAdvice';
import { type CheckFacts, checkLines, type CheckRow, checkRows, checkSummary, checkText } from '../shared/performanceCheck';
import { parseActiveScheme } from '../shared/windowsPower';
import { songFacts } from './diagnostics';
import { run } from './linuxSystem';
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
	commands(): vscode.Disposable[] {
		const command = (options?: { show?: boolean }) => (options?.show === false ? this.report() : this.show());
		return [vscode.commands.registerCommand('strdltn.performanceCheck', command), vscode.commands.registerCommand('strdltn.linuxPerformance', command)];
	}

	async report(): Promise<CheckReport> {
		const { facts, rows } = await this.check();
		return { facts, rows, text: await this.text(facts, rows) };
	}

	/** The modal: the rows, then Copy and the Linux buttons that apply. */
	async show(): Promise<void> {
		const { facts, rows, advice } = await this.check();
		const lines = checkLines(rows);
		for (const line of lines) this.p.output.appendLine(line);
		const linux = advice && this.p.linux;
		const notes = linux ? linux.buttonLines(advice) : [];
		const detail = [...lines, ...(notes.length ? ['', ...notes] : [])].join('\n');
		const chosen = await vscode.window.showInformationMessage(checkSummary(rows), { modal: true, detail }, 'Copy', ...(linux ? linux.buttons(advice) : []));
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
		await vscode.env.clipboard.writeText(text);
		void vscode.window.showInformationMessage('strdltn: the performance check is on the clipboard.');
	}

	private async facts(linux: LinuxFacts | undefined): Promise<CheckFacts> {
		const versions = process.versions as NodeJS.ProcessVersions & { electron?: string; chrome?: string };
		const cpus = os.cpus();
		const page = await this.page();
		const browser = this.p.remoteEngine.active;
		const pageThread = browser ? await this.p.audioThread.pageThread() : undefined;
		return {
			identity: this.p.identity,
			at: new Date().toISOString(),
			app: vscode.env.appName,
			vscode: vscode.version,
			electron: versions.electron,
			chrome: versions.chrome,
			platform: process.platform,
			arch: process.arch,
			os: linux ? linux.distro.name : process.platform === 'win32' ? `${os.version()} ${os.release()}` : `${os.type()} ${os.release()}`,
			kernel: { release: os.release(), ...(linux ? { realtime: linux.kernel.realtime } : {}) },
			cpu: linux?.cpu ?? { model: cpus[0]?.model.trim() ?? 'unknown', threads: cpus.length },
			power: linux ? linux.power : await this.windowsPlan(),
			threads: this.p.audioThread.status(),
			...(linux ? { linux } : {}),
			exe: process.execPath,
			engine: { host: browser ? 'browser' : 'webview', latency: latencyLabel(latencyOf(vscode.workspace.getConfiguration().get(LATENCY_SETTING))), ...(page ? { page } : {}), ...(pageThread ? { pageThread } : {}) },
			views: viewsInSight(this.p),
		};
	}

	/** The latencies and underruns of the song that plays: from the engine page's state, or its webview's Diagnostics lines. */
	private async page(): Promise<CheckFacts['engine']['page']> {
		const remote = this.p.remoteEngine;
		if (remote.active) {
			const playing = remote.playing;
			const state = playing && ((await remote.page.state()) as EngineState | undefined);
			return state ? { song: playing.uri.path.split('/').pop() ?? '?', ...enginePerf(state.audio) } : undefined;
		}
		const session = this.p.sessions.playingElsewhere();
		if (!session?.ready) return undefined;
		const [song] = await songFacts([session]);
		return song && { song: song.file, ...pagePerf(song.page) };
	}

	/** Windows' active power plan; powercfg answers in some tens of ms. */
	private async windowsPlan(): Promise<CheckFacts['power']> {
		if (process.platform !== 'win32') return undefined;
		try {
			const profile = parseActiveScheme(await run('powercfg', ['/getactivescheme']));
			return profile ? { profile, source: 'powercfg' } : undefined;
		} catch (error) {
			this.p.output.appendLine(`performance check: powercfg failed (${String(error)})`);
			return undefined;
		}
	}
}
