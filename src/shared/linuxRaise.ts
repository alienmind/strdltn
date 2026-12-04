// How the Linux performance helper raises a thread of a renderer (src/extension/linuxThreads.ts), decided from the
// renderer's own limits: the kernel checks the limits of the target thread, not the caller's (`RLIMIT_RTPRIO` and
// `RLIMIT_NICE` in `user_check_sched_setscheduler` and `is_nice_reduction`), and both are 0 on a default desktop.
// A user in a group with a limits file (`realtime` on Arch, `audio` on Debian with JACK's file, `pipewire` on Fedora)
// has them, and so has every process the session starts.
//
// Order: real-time (`SCHED_RR`) through `chrt` where RLIMIT_RTPRIO allows it, else the lowest nice RLIMIT_NICE allows
// through `os.setPriority`, else rtkit's `MakeThreadHighPriorityWithPID` through `busctl` (rtkit allows nice down to -15
// for a local session). Chromium asks for SCHED_RR 8 for the audio thread of a top-level page, nice -10 as its
// fallback, and nice -8 for a renderer's main thread when it is in front.
//
// To change the behavior, add a case to linuxRaise.test.ts first.
import { type ThreadLimits, type ThreadSched, niceFloor } from './linuxFacts.ts';

export type LinuxRaise =
	| { how: 'rr'; priority: number }
	| { how: 'nice'; nice: number }
	| { how: 'rtkit'; nice: number }
	| { how: 'none'; why: string };

/**
 * The targets. The main thread gets SCHED_RR 7, below the audio thread, so that the audio thread still takes the core
 * from it at once: at the same priority SCHED_RR would let the main thread run out its 100 ms slice first. Raising
 * the main thread too is from the measurement on the slow Linux PC (doc/ARCHITECTURE.md "Audio thread of the engine").
 */
export const LINUX_TARGET = {
	audio: { rr: 8, nice: -10 },
	main: { rr: 7, nice: -8 },
} as const;

/** The tools the routes need, found on the PATH. */
export interface RaiseTools {
	chrt: boolean;
	/** `busctl` and rtkit's D-Bus service both there. */
	rtkit: boolean;
}

/** How to raise a thread of `kind` in a renderer with `limits`. */
export function linuxRaise(kind: 'audio' | 'main', limits: ThreadLimits | undefined, tools: RaiseTools): LinuxRaise {
	const target = LINUX_TARGET[kind];
	if (limits && tools.chrt && limits.rtprio.soft >= target.rr) return { how: 'rr', priority: target.rr };
	const floor = limits ? niceFloor(limits) : 20;
	if (floor < 0) return { how: 'nice', nice: Math.max(target.nice, floor) };
	if (tools.rtkit) return { how: 'rtkit', nice: target.nice };
	const why = !limits ? 'the renderer\'s limits could not be read' : limits.rtprio.soft >= target.rr ? 'chrt (util-linux) is missing and RLIMIT_NICE is 0' : 'RLIMIT_RTPRIO and RLIMIT_NICE are 0 and rtkit is not there';
	return { how: 'none', why };
}

/** Whether a thread is where `raise` puts it, or higher. */
export function reached(sched: ThreadSched | undefined, raise: LinuxRaise): boolean {
	if (!sched || raise.how === 'none') return false;
	const realtime = sched.policy === 'rr' || sched.policy === 'fifo';
	if (raise.how === 'rr') return realtime && sched.rtPriority >= raise.priority;
	return realtime || sched.nice <= raise.nice;
}

/** The raise for a person: `SCHED_RR 8 (chrt)`, `nice -10`, `nice -10 (rtkit)`. */
export function raiseLabel(raise: LinuxRaise): string {
	if (raise.how === 'rr') return `SCHED_RR ${raise.priority} (chrt)`;
	if (raise.how === 'nice') return `nice ${raise.nice}`;
	if (raise.how === 'rtkit') return `nice ${raise.nice} (rtkit)`;
	return `not raised: ${raise.why}`;
}

/** The command line of a route that runs a tool: `chrt -r -p 8 <tid>`, rtkit's call through busctl. */
export function raiseCommand(raise: LinuxRaise, pid: number, tid: number): [string, string[]] | undefined {
	if (raise.how === 'rr') return ['chrt', ['-r', '-p', String(raise.priority), String(tid)]];
	if (raise.how === 'rtkit') return ['busctl', ['call', '--system', 'org.freedesktop.RealtimeKit1', '/org/freedesktop/RealtimeKit1', 'org.freedesktop.RealtimeKit1', 'MakeThreadHighPriorityWithPID', 'tti', String(pid), String(tid), String(raise.nice)]];
	return undefined;
}
