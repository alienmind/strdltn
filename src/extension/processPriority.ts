// The OS priority of a process: of this extension host (strdltn.midi.highPriority) or of an engine's renderer
// (strdltn.engine.highPriority). Raising needs rights a normal user may not have on macOS and Linux.
import os from 'node:os';

export const { PRIORITY_HIGH, PRIORITY_NORMAL } = os.constants.priority;

/** Sets the priority of `pid` (this process when undefined) and returns the one it had. Throws as `os.setPriority` does. */
export function changePriority(pid: number | undefined, priority: number): number {
	const before = pid === undefined ? os.getPriority() : os.getPriority(pid);
	if (pid === undefined) os.setPriority(priority);
	else os.setPriority(pid, priority);
	return before;
}

/** The priority of `pid` now, or undefined when the process is gone. */
export function priorityOf(pid: number): number | undefined {
	try {
		return os.getPriority(pid);
	} catch {
		// ESRCH: the process ended; there is no priority to report.
		return undefined;
	}
}

/** The OS refused for lack of rights: trying again will not help. A process that ended is not that. */
export function isRefused(error: unknown): boolean {
	const code = (error as { code?: unknown } | undefined)?.code;
	return code === 'EPERM' || code === 'EACCES';
}
