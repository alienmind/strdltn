// The raised threads of a playing song, the performance check and, on Linux, its helper: what activate() sets up for
// them, and the blocks they add to `strdltn: Diagnostics`.
import { desktop } from '#desktop';
import { desk, type Disposable, type Log, machine } from '#host';
import { AudioThread, type ThreadSource } from './audioThread';
import { PerformanceCheck } from './performanceCheck';
import type { Parts } from './parts';
import type { Session } from './session';

/** A page may raise no thread. */
const NO_THREADS: ThreadSource = { available: false, load: () => undefined, missing: () => 'engine threads: not listed, a web page cannot raise threads' };

export function createAudioThread(output: Log, sessions: () => Iterable<Session>, elsewhere: () => boolean): AudioThread {
	return new AudioThread(desktop?.localThreads(output) ?? NO_THREADS, output, sessions, elsewhere);
}

/** The performance check everywhere, and its Linux helper on Linux in a local window. */
export function setupThreads(p: Parts): Disposable[] {
	p.check = new PerformanceCheck(p);
	const commands = p.check.commands();
	if (!desktop || machine.system !== 'linux' || desk.about.remote) return commands;
	p.linux = new desktop.LinuxPerformance(p.output, p.audioThread, p.check);
	p.linux.start();
	return [...commands, p.linux];
}

/** The engine threads, then the performance check. */
export async function threadReport(p: Parts): Promise<string[]> {
	return [...(await p.audioThread.report()), ...(await p.check.lines())];
}
