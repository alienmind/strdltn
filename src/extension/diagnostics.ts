// `strdltn: Diagnostics`: one block in the strdltn output channel, also on the clipboard, that a tester pastes into an
// issue. The editor's facts come from here, each song's page answers for itself (src/webview/diagnose.ts).
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { diagnosticsReport, type HostFacts, PAGE_PREFIX, type SongFacts } from '../shared/diagnostics';
import type { MidiBridge } from './midi';
import type { Session } from './session';

/** `git describe` of the checkout this bundle was built from. Set by scripts/build.mjs. */
declare const __BUILD__: string;

/** How long the pages get to answer. They answer in a few ms; a page that hangs is itself the finding. */
const PAGE_WAIT_MS = 1000;

/** Which copy runs: the promoted one (extensionMode Production) or the work in progress in a development host. */
export function identityOf(context: vscode.ExtensionContext): string {
	return `strdltn ${context.extension.packageJSON.version} (build ${__BUILD__}, ${vscode.ExtensionMode[context.extensionMode].toLowerCase()})`;
}

function hostFacts(identity: string, midi: MidiBridge): HostFacts {
	const versions = process.versions as NodeJS.ProcessVersions & { electron?: string; chrome?: string };
	const sandbox = process.env.FLATPAK_ID ? `Flatpak ${process.env.FLATPAK_ID}` : process.env.SNAP_NAME ? `Snap ${process.env.SNAP_NAME}` : undefined;
	const inputs = midi.knownInputs();
	return {
		identity,
		vscode: vscode.version,
		appName: vscode.env.appName,
		appHost: vscode.env.appHost,
		uiKind: vscode.UIKind[vscode.env.uiKind],
		remote: vscode.env.remoteName,
		electron: versions.electron,
		chrome: versions.chrome,
		node: versions.node,
		platform: process.platform,
		arch: process.arch,
		osRelease: os.release(),
		sandbox,
		midi: midi.workerEnv() ? `available, ${inputs.length} input${inputs.length === 1 ? '' : 's'}` : 'not available',
	};
}

export async function songFacts(sessions: readonly Session[]): Promise<SongFacts[]> {
	const before = sessions.map((session) => session.logs.length);
	// Each page answers through its log (src/webview/diagnose.ts).
	const asked = sessions.map((session) => {
		if (session.ready) session.post({ type: 'diagnose' });
		return session.ready;
	});
	if (asked.some(Boolean)) await new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
	return sessions.map((session, i) => ({
		file: path.basename(session.document.uri.path),
		mode: session.mode,
		ready: session.ready,
		started: session.started,
		audio: session.state.audio,
		needsClick: session.state.needsClick,
		...(session.error ? { error: session.error } : {}),
		page: session.logs
			.slice(before[i])
			.map((line) => line.slice(line.indexOf(PAGE_PREFIX)))
			.filter((line) => line.startsWith(PAGE_PREFIX)),
	}));
}

/** The command: writes the report, shows the channel, copies the report and returns it. */
export function registerDiagnostics(identity: string, output: vscode.OutputChannel, midi: MidiBridge, sessions: () => Iterable<Session>, threads: () => Promise<string[]>): vscode.Disposable {
	return vscode.commands.registerCommand('strdltn.diagnostics', async () => {
		const report = diagnosticsReport(hostFacts(identity, midi), await songFacts([...sessions()]), await threads());
		for (const line of report) output.appendLine(line);
		output.show(true);
		await vscode.env.clipboard.writeText(report.join('\n'));
		void vscode.window.showInformationMessage('strdltn: diagnostics copied to the clipboard and written to Output > strdltn.');
		return report.join('\n');
	});
}
