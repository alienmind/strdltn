// The ThreadHost of this machine for src/extension/audioThread.ts: Windows through the downloaded audio helper,
// Linux through `/proc`, `os.setPriority` and `chrt`. macOS has none: no process may raise a thread of another
// without its task port (doc/TODO.md).
import * as vscode from 'vscode';
import type { NamedThread, ThreadLift } from '../shared/audioThread';
import { priorityName } from '../shared/engineThreads';
import type { AudioHelper } from './audioHelper';
import type { RaiseResult, ThreadHost, ThreadSource } from './audioThread';
import { LinuxThreads } from './linuxThreads';
import { WindowsThreads } from './windowsThreads';

/** The Koffi binding as a ThreadHost: the renderers are the children of VS Code's main process, this host's parent. */
class WindowsThreadHost implements ThreadHost {
	constructor(private readonly windows: WindowsThreads) {}

	async threads(): Promise<NamedThread[]> {
		return this.windows.childThreads(process.ppid);
	}

	async raise(lift: ThreadLift): Promise<RaiseResult | undefined> {
		const result = this.windows.setPriority(lift.tid, lift.priority);
		return result && { before: priorityName(result.before), after: priorityName(result.after), ok: result.after === lift.priority };
	}

	async levels(threads: readonly NamedThread[]) {
		return threads.map((t) => ({ ...t, priority: this.windows.priorityOf(t.tid) }));
	}
}

function windowsSource(helper: AudioHelper): ThreadSource {
	return {
		get available() {
			return helper.available;
		},
		load: () => {
			const binary = helper.binary();
			return binary ? new WindowsThreadHost(new WindowsThreads(binary)) : undefined;
		},
		missing: () => (helper.available ? 'engine threads: not listed, the audio helper is not installed (strdltn: Download the audio helper...)' : 'engine threads: not listed, no thread helper for this machine'),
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

/** The source for this platform. `sandboxed`: VS Code in a Flatpak or Snap on Linux. */
export function threadSource(helper: AudioHelper, sandboxed: boolean): ThreadSource {
	if (process.platform === 'win32') return windowsSource(helper);
	if (process.platform === 'linux') return linuxSource(sandboxed);
	return NONE;
}
