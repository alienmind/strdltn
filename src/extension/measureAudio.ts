// `strdltn: Measure audio`: measures, bar by bar, what the song that plays sounds like in this editor (late and
// dropped notes, audio thread underruns, main thread stalls), and writes the report to the output channel, the
// clipboard and a JSON file. `strdltn: Copy the audio probe for the browser` gives the same probe for upstream's page,
// so the two compare. The measuring is in the page: src/webview/audioProbe.ts.
import * as os from 'node:os';
import * as vscode from 'vscode';
import { Answers } from '../shared/answers';
import { type AudioReport, audioReportLines, checkMeasurement, type HostAudioFacts } from '../shared/audioReport';
import { latencyLabel, latencyOf } from '../shared/latency';
import type { FromWebview } from '../shared/protocol';
import type { Parts } from './parts';
import type { Session } from './session';

/** 4 loops of the 8 bar stress loop. */
const DEFAULT_BARS = 32;
/** The longest a bar may take, s: a song at 30 bpm. The answer waits this long per bar before it gives up. */
const SLOWEST_BAR_S = 8;
/** How long a song gets to start after Play, ms: the first play loads the sample packs. */
const START_MS = 30_000;

type Answer = Extract<FromWebview, { type: 'audioMeasured' }>;

export class MeasureAudio {
	private readonly answers = new Answers<Answer>();

	constructor(private readonly p: Parts) {}

	commands(): vscode.Disposable[] {
		return [
			vscode.commands.registerCommand('strdltn.measureAudio', (options?: { bars?: number }) => this.run(options?.bars)),
			vscode.commands.registerCommand('strdltn.copyAudioProbe', () => this.copyProbe()),
		];
	}

	/** The answer of a page to `measureAudio`. */
	answer(message: Answer): void {
		this.answers.answer(message.id, message);
	}

	/** Measures and reports. Returns the report, for the integration test; undefined when nothing was measured. */
	async run(bars?: number): Promise<AudioReport | undefined> {
		const count = bars ?? (await askBars());
		if (!count) return undefined;
		const session = await this.playingSession();
		if (!session) {
			void vscode.window.showWarningMessage('strdltn: Measure audio needs a song that plays. Open a .strudel file and press Play, then run it again.');
			return undefined;
		}
		const answer = await this.measure(session, count);
		const measurement = checkMeasurement(answer?.measurement);
		if (!measurement) {
			const why = answer?.error ?? (answer ? 'the page sent no measurement' : 'the page did not answer');
			this.p.output.appendLine(`audio measurement failed: ${why}`);
			void vscode.window.showErrorMessage(`strdltn: the audio measurement failed: ${why}`);
			return undefined;
		}
		const report: AudioReport = { host: this.hostFacts(session), measurement };
		await this.write(session, report);
		return report;
	}

	/** The song that plays, or the song in front started. */
	private async playingSession(): Promise<Session | undefined> {
		const playing = this.p.sessions.playingElsewhere();
		if (playing) return playing;
		const native = vscode.window.activeTextEditor?.document;
		const session = this.p.sessions.frontEditor() ?? (native?.languageId === 'strudel' ? this.p.sessions.ready(native) : undefined);
		if (session) session.play();
		else if (native?.languageId === 'strudel') this.p.sessions.play(native);
		else return undefined;
		return poll(() => this.p.sessions.playingElsewhere(), START_MS);
	}

	private async measure(session: Session, bars: number): Promise<Answer | undefined> {
		const name = session.document.uri.path.split('/').pop();
		// After a Play from a stopped song the webview's scheduler starts before the page takes the song over. That
		// webview is silent in browser mode, its context never runs, so measured there the bars never end.
		if (this.p.remoteEngine.active) await poll(() => (this.p.remoteEngine.owns(session) ? true : undefined), START_MS);
		// The song sounds in the engine page: the page measures, with the same probe.
		if (this.p.remoteEngine.owns(session)) return this.p.remoteEngine.measure(bars).then((measurement) => ({ type: 'audioMeasured', id: 0, measurement }));
		return Promise.resolve(
			vscode.window.withProgress(
				{ location: vscode.ProgressLocation.Notification, title: `strdltn: measuring ${bars} bars of ${name}. Keep the views as they are while it plays`, cancellable: true },
				(_progress, token) => {
					// Cancel ends the measurement with the bars so far; the page answers with them.
					token.onCancellationRequested(() => session.post({ type: 'measureAudioStop' }));
					return this.answers.ask((id) => {
						if (!session.ready) return false;
						session.post({ type: 'measureAudio', id, bars });
						return true;
					}, ((bars + 2) * SLOWEST_BAR_S + 15) * 1000);
				},
			),
		);
	}

	private hostFacts(session: Session): HostAudioFacts {
		const versions = process.versions as NodeJS.ProcessVersions & { electron?: string; chrome?: string };
		const cpus = os.cpus();
		const config = vscode.workspace.getConfiguration('strdltn');
		return {
			at: new Date().toISOString(),
			identity: this.p.identity,
			vscode: vscode.version,
			electron: versions.electron,
			chrome: versions.chrome,
			platform: `${process.platform} ${process.arch} ${os.release()}`,
			cpus: cpus.length,
			cpuModel: cpus[0]?.model.trim() ?? '?',
			song: `${session.document.uri.path.split('/').pop()} (${session.mode})`,
			views: viewsInSight(this.p),
			settings: { highPriority: config.get('engine.highPriority'), frameRate: config.get('visuals.frameRate'), visualsInEditor: config.get('visuals.inEditor'), engineHost: this.p.remoteEngine.active ? 'browser' : 'webview', latency: latencyLabel(latencyOf(config.get('engine.latency'))) },
		};
	}

	/** The table to the output channel, the JSON to the clipboard and to a file. */
	private async write(session: Session, report: AudioReport): Promise<void> {
		const json = JSON.stringify(report, null, 2);
		for (const line of audioReportLines(report)) this.p.output.appendLine(line);
		this.p.output.show(true);
		await vscode.env.clipboard.writeText(json);
		const file = await reportFile(session.document.uri, report.host?.at ?? new Date().toISOString());
		try {
			await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(json));
			this.p.output.appendLine(`audio measurement saved to ${vscode.workspace.asRelativePath(file)}`);
		} catch (error) {
			this.p.output.appendLine(`audio measurement not saved to ${file.fsPath}: ${(error as Error).message}`);
		}
		const { glitchBars, bars } = report.measurement.summary;
		void vscode.window.showInformationMessage(`strdltn: ${glitchBars} of ${bars} bars glitched. The report is in Output > strdltn and on the clipboard.`);
	}

	private async copyProbe(): Promise<void> {
		const file = vscode.Uri.joinPath(this.p.context.extensionUri, 'dist', 'strdltn-audio-probe.js');
		const code = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
		await vscode.env.clipboard.writeText(code);
		void vscode.window.showInformationMessage(
			'strdltn: the audio probe is on the clipboard. In upstream Strudel open DevTools (F12) > Console, paste it, play the song, then type strdltnAudio.start(32).',
		);
	}
}

/** The strdltn views in sight that draw while a song plays. */
export function viewsInSight(p: Parts): string[] {
	const views: [string, boolean][] = [
		['Faders', p.mixerPlace.visible],
		['Devices (Rack)', p.devices.visible],
		['Arrangement', p.arrangement.visible],
		['Stage', [...p.sessions.all].some((s) => s.mode === 'stage')],
	];
	return views.filter(([, visible]) => visible).map(([view]) => view);
}

async function askBars(): Promise<number | undefined> {
	const choices = [DEFAULT_BARS, 8, 64].map((bars) => ({ label: `${bars} bars`, bars }));
	const picked = await vscode.window.showQuickPick(choices, { title: 'strdltn: Measure audio', placeHolder: 'How many bars to measure, after one warm-up bar' });
	return picked?.bars;
}

/** `strdltn-audio-<time>.json` in the workspace's .strdltn/ folder when it has one, else next to the song. */
async function reportFile(song: vscode.Uri, at: string): Promise<vscode.Uri> {
	const name = `strdltn-audio-${at.replace(/[:.]/g, '-')}.json`;
	const folder = vscode.workspace.getWorkspaceFolder(song)?.uri;
	const hidden = folder && vscode.Uri.joinPath(folder, '.strdltn');
	const hasHidden = hidden && (await vscode.workspace.fs.stat(hidden).then((stat) => (stat.type & vscode.FileType.Directory) !== 0, () => false));
	return hidden && hasHidden ? vscode.Uri.joinPath(hidden, name) : vscode.Uri.joinPath(song, '..', name);
}

/** The value of `find` once it has one, or undefined after `ms`. */
async function poll<T>(find: () => T | undefined, ms: number): Promise<T | undefined> {
	const end = Date.now() + ms;
	for (let found = find(); ; found = find()) {
		if (found !== undefined || Date.now() > end) return found;
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
}
