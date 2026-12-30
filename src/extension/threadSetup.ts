// The raised threads of a playing song, the performance check and, on Linux, its helper: what activate() sets up for
// them, and the blocks they add to `strdltn: Diagnostics`.
import { desk, type Disposable, home, type Log } from '#host';
import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import { sandboxOf } from '../shared/linuxFacts';
import { PRIORITY_HELPER } from '../shared/nativeBinaries';
import { AudioThread } from './audioThread';
import { LinuxPerformance } from './linuxPerformance';
import { bundledBinary } from './nativeBinaries';
import { PerformanceCheck } from './performanceCheck';
import type { Parts } from './parts';
import type { Session } from './session';
import { threadSource } from './threadSources';

/** VS Code in a Flatpak or a Snap on Linux: its renderers are not ours to raise. */
function linuxSandboxed(): boolean {
	return process.platform === 'linux' && !!sandboxOf(process.env, existsSync('/.flatpak-info'));
}

export function createAudioThread(context: vscode.ExtensionContext, output: Log, sessions: () => Iterable<Session>, elsewhere: () => boolean): AudioThread {
	const helper = process.platform === 'win32' ? bundledBinary(home.tool.at('dist').disk, PRIORITY_HELPER, output) : undefined;
	return new AudioThread(threadSource(helper, linuxSandboxed()), output, sessions, elsewhere);
}

/** The performance check everywhere, and its Linux helper on Linux in a local window. */
export function setupThreads(p: Parts): Disposable[] {
	p.check = new PerformanceCheck(p);
	const commands = p.check.commands();
	if (process.platform !== 'linux' || desk.about.remote) return commands;
	p.linux = new LinuxPerformance(p.output, p.audioThread, p.check);
	p.linux.start();
	return [...commands, p.linux];
}

/** The engine threads, then the performance check. */
export async function threadReport(p: Parts): Promise<string[]> {
	return [...(await p.audioThread.report()), ...(await p.check.lines())];
}
