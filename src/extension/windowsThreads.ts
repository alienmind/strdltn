// The Windows calls behind src/extension/audioThread.ts, through the priority helper in dist/native/ (a Node-API addon
// of 122 lines of C, github.com/alienmind/strdltn-priority-helper): the named threads of the processes under one
// parent, and setting the priority of one thread. In this process, with no PowerShell and no child process, so a
// locked-down machine that blocks scripts still runs it. The helper takes one Toolhelp32 snapshot for the children
// and one per child for its threads; it has no call that reads a priority back.
import type { NamedThread } from '../shared/audioThread';

/** The helper's exports (its README). It throws only on an argument that is not a number or a failed snapshot. */
interface PriorityHelper {
	/** Process ids whose parent is `pid`. */
	children(pid: number): number[];
	/** Threads of process `pid`; name '' where Windows has none. [] for a process that does not exist. */
	threads(pid: number): { id: number; name: string }[];
	/** SetThreadPriority on thread `threadId`. False when it is gone, or access is denied or refused. */
	setPriority(threadId: number, priority: number): boolean;
}

export class WindowsThreads {
	private readonly helper: PriorityHelper;

	/** Loads the binary at `binary`. Throws when it does not load: a wrong file, or another platform. */
	constructor(binary: string) {
		// A runtime path, outside the bundle.
		this.helper = require(binary) as PriorityHelper;
	}

	/** The threads of every process whose parent is `parent`, with their names. A process that ended meanwhile has none. */
	childThreads(parent: number): NamedThread[] {
		return this.helper.children(parent).flatMap((pid) => this.helper.threads(pid).map((t) => ({ pid, tid: t.id, name: t.name })));
	}

	/** Sets the priority of thread `tid`; true when Windows took it. */
	setPriority(tid: number, priority: number): boolean {
		return this.helper.setPriority(tid, priority);
	}
}
