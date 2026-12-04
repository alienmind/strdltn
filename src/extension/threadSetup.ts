// The raised threads of a playing song and, on Linux, the performance helper: what activate() sets up for them, and
// the blocks they add to `strdltn: Diagnostics`.
import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import { sandboxOf } from '../shared/linuxFacts';
import { PRIORITY_HELPER } from '../shared/nativeBinaries';
import { AudioThread } from './audioThread';
import { LinuxPerformance } from './linuxPerformance';
import { bundledBinary } from './nativeBinaries';
import type { Parts } from './parts';
import type { Session } from './session';
import { threadSource } from './threadSources';

/** VS Code in a Flatpak or a Snap on Linux: its renderers are not ours to raise. */
function linuxSandboxed(): boolean {
	return process.platform === 'linux' && !!sandboxOf(process.env, existsSync('/.flatpak-info'));
}

export function createAudioThread(context: vscode.ExtensionContext, output: vscode.OutputChannel, sessions: () => Iterable<Session>, elsewhere: () => boolean): AudioThread {
	const helper = process.platform === 'win32' ? bundledBinary(context.asAbsolutePath('dist'), PRIORITY_HELPER, output) : undefined;
	return new AudioThread(threadSource(helper, linuxSandboxed()), output, sessions, elsewhere);
}

/** The Linux helper, on Linux in a local window; the command answers everywhere. */
export function setupThreads(p: Parts): vscode.Disposable[] {
	const command = vscode.commands.registerCommand('strdltn.linuxPerformance', () => (p.linux ? p.linux.showDetails() : vscode.window.showInformationMessage('strdltn: Linux performance is for desktop VS Code on Linux.')));
	if (process.platform !== 'linux' || vscode.env.remoteName) return [command];
	p.linux = new LinuxPerformance(p.context, p.output, p.audioThread);
	p.linux.start();
	return [command, p.linux];
}

/** The engine threads, then on Linux the "Linux performance" block. */
export async function threadReport(p: Parts): Promise<string[]> {
	return [...(await p.audioThread.report()), ...(p.linux ? await p.linux.report() : [])];
}
