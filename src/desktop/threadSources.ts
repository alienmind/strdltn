// The ThreadHost of this machine for src/extension/audioThread.ts: Windows through the priority helper in dist/native/,
// Linux through `/proc`, `os.setPriority` and `chrt`. macOS has none: no process may raise a thread of another
// without its task port.
import { existsSync } from 'node:fs';
import { desk, home, type Log } from '#host';
import type { NamedThread, ThreadLift } from '../shared/audioThread';
import { priorityName } from '../shared/engineThreads';
import type { RaiseResult, ThreadHost, ThreadSource } from '../extension/audioThread';
import { LinuxThreads } from './linuxThreads';
import { WindowsThreads } from './windowsThreads';
import { sandboxOf } from '../shared/linuxFacts';
import { PRIORITY_HELPER } from '../shared/nativeBinaries';
import { bundledBinary } from './nativeBinaries';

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
		available: !desk.about.remote && !sandboxed,
		load: () => (host ??= new LinuxThreads()),
		missing: () => (sandboxed ? 'engine threads: not listed, VS Code runs in a Flatpak or Snap (see "Linux performance")' : 'engine threads: not listed'),
	};
}

const NONE: ThreadSource = { available: false, load: () => undefined, missing: () => `engine threads: not listed, strdltn cannot raise threads on ${process.platform}` };

/** VS Code in a Flatpak or a Snap on Linux: its renderers are not ours to raise. */
const sandboxed = () => !!sandboxOf(process.env, existsSync('/.flatpak-info'));

/** The source for this computer: on Windows with the priority helper, which a build or a remote window may not have. */
export function localThreads(output: Log): ThreadSource {
	if (process.platform === 'win32') return windowsSource(bundledBinary(home.tool.at('dist').disk, PRIORITY_HELPER, output));
	if (process.platform === 'linux') return linuxSource(sandboxed());
	return NONE;
}
