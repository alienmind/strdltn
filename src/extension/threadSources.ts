// The ThreadHost of this machine for src/extension/audioThread.ts: Windows through the priority helper in dist/native/,
// Linux through `/proc`, `os.setPriority` and `chrt`. macOS has none: no process may raise a thread of another
// without its task port (doc/TODO.md).
import * as vscode from 'vscode';
import type { NamedThread, ThreadLift } from '../shared/audioThread';
import { priorityName } from '../shared/engineThreads';
import type { RaiseResult, ThreadHost, ThreadSource } from './audioThread';
import { LinuxThreads } from './linuxThreads';
import { WindowsThreads } from './windowsThreads';

/**
 * The helper as a ThreadHost: the renderers are the children of VS Code's main process, this host's parent. The helper
 * cannot read a priority, so a raise has no "before", and Diagnostics shows the level strdltn set and nothing for the
 * other threads.
 */
class WindowsThreadHost implements ThreadHost {
	/** The priority each thread was set to, by thread id. */
	private readonly set = new Map<number, number>();

	constructor(private readonly windows: WindowsThreads) {}

	async threads(): Promise<NamedThread[]> {
		return this.windows.childThreads(process.ppid);
	}

	async raise(lift: ThreadLift): Promise<RaiseResult | undefined> {
		const ok = this.windows.setPriority(lift.tid, lift.priority);
		if (ok) this.set.set(lift.tid, lift.priority);
		return { after: priorityName(lift.priority), ok };
	}

	async levels(threads: readonly NamedThread[]) {
		return threads.map((t) => {
			const priority = this.set.get(t.tid);
			return priority === undefined ? { ...t, label: 'not read' } : { ...t, priority };
		});
	}
}

function windowsSource(binary: string | undefined): ThreadSource {
	return {
		available: !!binary,
		load: () => (binary ? new WindowsThreadHost(new WindowsThreads(binary)) : undefined),
		missing: () => `engine threads: not listed, this build has no priority helper for ${process.platform}-${process.arch}`,
	};
}

function linuxSource(sandboxed: boolean): ThreadSource {
	let host: LinuxThreads | undefined;
	return {
		available: !vscode.env.remoteName && !sandboxed,
		load: () => (host ??= new LinuxThreads()),
		missing: () => (sandboxed ? 'engine threads: not listed, VS Code runs in a Flatpak or Snap (see "Linux performance")' : 'engine threads: not listed'),
	};
}

const NONE: ThreadSource = { available: false, load: () => undefined, missing: () => `engine threads: not listed, strdltn cannot raise threads on ${process.platform}` };

/**
 * The source for this platform. `helper`: the priority helper's binary on Windows, undefined where the build has none
 * or in a remote window. `sandboxed`: VS Code in a Flatpak or Snap on Linux.
 */
export function threadSource(helper: string | undefined, sandboxed: boolean): ThreadSource {
	if (process.platform === 'win32') return windowsSource(helper);
	if (process.platform === 'linux') return linuxSource(sandboxed);
	return NONE;
}
