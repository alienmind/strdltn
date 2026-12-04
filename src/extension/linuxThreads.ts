// The Linux ThreadHost of src/extension/audioThread.ts: the renderers of this VS Code found in `/proc`, their threads
// by `/proc/<pid>/task/<tid>/comm`, and a raise by the route src/shared/linuxRaise.ts picks from the renderer's own
// limits: `chrt` (util-linux) for real-time, `os.setPriority` on the thread id for nice, rtkit through `busctl`.
//
// Which processes are this VS Code's renderers is decided by src/shared/linuxProcesses.ts from what this file reads in
// `/proc`: the raw cmdline, the PPid and uid of `status`, and the `exe` link of a renderer. Only unit-tested parts
// decide (doc/ARCHITECTURE.md "Audio thread of the engine").
import * as os from 'node:os';
import { realpath } from 'node:fs/promises';
import { isAudioThread, type NamedThread, type ThreadLift } from '../shared/audioThread';
import type { EngineThread } from '../shared/engineThreads';
import { parseLimits, parseStat, parseStatus, schedLabel, type ThreadLimits, type ThreadSched } from '../shared/linuxFacts';
import { findVsCode, type HostIdentity, isRendererCmdline, type ProcEntry, type ProcessScan, scanLine, type VsCodeProcess } from '../shared/linuxProcesses';
import { linuxRaise, raiseCommand, type RaiseTools, reached } from '../shared/linuxRaise';
import type { RaiseResult, ThreadHost } from './audioThread';
import { exists, list, readLink, readText, run, which } from './linuxSystem';

/** rtkit's D-Bus service file: rtkit is started on the first call when it is installed. */
export const RTKIT_SERVICE = '/usr/share/dbus-1/system-services/org.freedesktop.RealtimeKit1.service';

export class LinuxThreads implements ThreadHost {
	private tools: Promise<RaiseTools> | undefined;
	private exe: Promise<string> | undefined;

	/** The tools the raise routes need, looked up once. */
	raiseTools(): Promise<RaiseTools> {
		this.tools ??= (async () => ({ chrt: !!(await which('chrt')), rtkit: !!(await which('busctl')) && (await exists(RTKIT_SERVICE)) }))();
		return this.tools;
	}

	/** Every process of this VS Code, and whether it is a renderer. */
	async processes(): Promise<VsCodeProcess[]> {
		return (await this.walk()).found;
	}

	async threads(): Promise<NamedThread[]> {
		return (await this.renderers()).threads;
	}

	/** A fresh walk for a person: what was scanned and how many of this VS Code's renderers have an audio thread. */
	async scan(): Promise<string> {
		const { scan, threads } = await this.renderers();
		return scanLine(scan, new Set(threads.filter((t) => isAudioThread(t.name)).map((t) => t.pid)).size);
	}

	async raise(lift: ThreadLift): Promise<RaiseResult | undefined> {
		const before = await this.sched(lift.pid, lift.tid);
		if (!before) return undefined;
		const raise = linuxRaise(lift.kind, await this.limits(lift.pid), await this.raiseTools());
		if (reached(before, raise)) return { before: schedLabel(before), after: schedLabel(before), ok: true };
		if (raise.how === 'none') return { before: schedLabel(before), after: schedLabel(before), ok: false, error: raise.why };
		let error: string | undefined;
		try {
			const command = raiseCommand(raise, lift.pid, lift.tid);
			if (command) await run((await which(command[0])) ?? command[0], command[1]);
			else if (raise.how === 'nice') os.setPriority(lift.tid, raise.nice);
		} catch (caught) {
			error = (caught as Error).message;
		}
		const after = await this.sched(lift.pid, lift.tid);
		return { before: schedLabel(before), after: schedLabel(after), ok: reached(after, raise), ...(error ? { error } : {}) };
	}

	async levels(threads: readonly NamedThread[]): Promise<EngineThread[]> {
		return Promise.all(threads.map(async (t) => ({ ...t, label: schedLabel(await this.sched(t.pid, t.tid)) })));
	}

	/** The limits of a process as the kernel checks them for its threads. */
	async limits(pid: number | 'self'): Promise<ThreadLimits | undefined> {
		const text = await readText(`/proc/${pid}/limits`);
		return text === undefined ? undefined : parseLimits(text);
	}

	private async sched(pid: number, tid: number): Promise<ThreadSched | undefined> {
		const text = await readText(`/proc/${pid}/task/${tid}/stat`);
		return text === undefined ? undefined : parseStat(text);
	}

	/** The named threads of this VS Code's renderers, with the walk that found them. */
	private async renderers(): Promise<{ threads: NamedThread[]; scan: ProcessScan }> {
		const { found, scan } = await this.walk();
		const threads: NamedThread[] = [];
		for (const { pid } of found.filter((p) => p.renderer)) {
			for (const task of await list(`/proc/${pid}/task`)) {
				const name = await readText(`/proc/${pid}/task/${task}/comm`);
				if (name !== undefined) threads.push({ pid, tid: Number(task), name: name.trim() });
			}
		}
		return { threads, scan };
	}

	/** One walk through `/proc`: every process that can be read, then the pure choice of this VS Code's. */
	private async walk(): Promise<{ found: VsCodeProcess[]; scan: ProcessScan }> {
		const entries: ProcEntry[] = [];
		for (const name of await list('/proc')) {
			if (!/^d+$/.test(name)) continue;
			const cmdline = await readText(`/proc/${name}/cmdline`);
			// A process that ended during the walk, or a kernel thread (empty cmdline): nothing to match.
			if (!cmdline) continue;
			const { uid, ppid } = parseStatus((await readText(`/proc/${name}/status`)) ?? '');
			const exe = isRendererCmdline(cmdline) ? await readLink(`/proc/${name}/exe`) : undefined;
			entries.push({ pid: Number(name), cmdline, ...(uid === undefined ? {} : { uid }), ...(ppid === undefined ? {} : { ppid }), ...(exe === undefined ? {} : { exe }) });
		}
		return findVsCode(entries, await this.identity());
	}

	private async identity(): Promise<HostIdentity> {
		// An execPath that does not resolve is compared as it is.
		this.exe ??= realpath(process.execPath).catch(() => process.execPath);
		const exe = await this.exe;
		const uid = process.getuid?.();
		return { pid: process.pid, ppid: process.ppid, ...(uid === undefined ? {} : { uid }), exes: exe === process.execPath ? [exe] : [exe, process.execPath] };
	}
}
