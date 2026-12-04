// The Linux ThreadHost of src/extension/audioThread.ts: the renderers of this VS Code found in `/proc`, their threads
// by `/proc/<pid>/task/<tid>/comm`, and a raise by the route src/shared/linuxRaise.ts picks from the renderer's own
// limits: `chrt` (util-linux) for real-time, `os.setPriority` on the thread id for nice, rtkit through `busctl`.
//
// Renderers are children of Chromium's zygote, not of VS Code's main process, so the walk takes every process of this
// user that runs this executable with `--type=renderer`. Only unit-tested parts decide; this file was not run on Linux
// by its authors (doc/ARCHITECTURE.md "Audio thread of the engine").
import * as os from 'node:os';
import { realpath } from 'node:fs/promises';
import { basename } from 'node:path';
import type { NamedThread, ThreadLift } from '../shared/audioThread';
import type { EngineThread } from '../shared/engineThreads';
import { parseLimits, parseStat, parseStatus, schedLabel, type ThreadLimits, type ThreadSched } from '../shared/linuxFacts';
import { linuxRaise, raiseCommand, type RaiseTools, reached } from '../shared/linuxRaise';
import type { RaiseResult, ThreadHost } from './audioThread';
import { exists, list, readText, run, which } from './linuxSystem';

/** rtkit's D-Bus service file: rtkit is started on the first call when it is installed. */
export const RTKIT_SERVICE = '/usr/share/dbus-1/system-services/org.freedesktop.RealtimeKit1.service';

/** A process of this VS Code, from `/proc`. */
export interface VsCodeProcess {
	pid: number;
	renderer: boolean;
}

export class LinuxThreads implements ThreadHost {
	private tools: Promise<RaiseTools> | undefined;
	private exe: Promise<string> | undefined;

	/** The tools the raise routes need, looked up once. */
	raiseTools(): Promise<RaiseTools> {
		this.tools ??= (async () => ({ chrt: !!(await which('chrt')), rtkit: !!(await which('busctl')) && (await exists(RTKIT_SERVICE)) }))();
		return this.tools;
	}

	/** Every process of this user that runs VS Code's executable, and whether it is a renderer. */
	async processes(): Promise<VsCodeProcess[]> {
		// An execPath that does not resolve is compared as it is.
		this.exe ??= realpath(process.execPath).catch(() => process.execPath);
		const exe = await this.exe;
		const uid = process.getuid?.();
		const found: VsCodeProcess[] = [];
		for (const name of await list('/proc')) {
			if (!/^\d+$/.test(name)) continue;
			const args = (await readText(`/proc/${name}/cmdline`))?.split('\0');
			const program = args?.[0];
			if (!program || !(await this.sameProgram(program, exe))) continue;
			const status = await readText(`/proc/${name}/status`);
			if (uid !== undefined && status && parseStatus(status).uid !== uid) continue;
			found.push({ pid: Number(name), renderer: args.includes('--type=renderer') });
		}
		return found;
	}

	async threads(): Promise<NamedThread[]> {
		const threads: NamedThread[] = [];
		for (const { pid } of (await this.processes()).filter((p) => p.renderer)) {
			for (const task of await list(`/proc/${pid}/task`)) {
				const name = await readText(`/proc/${pid}/task/${task}/comm`);
				if (name !== undefined) threads.push({ pid, tid: Number(task), name: name.trim() });
			}
		}
		return threads;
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

	/**
	 * Whether `program` (a process's argv[0]) is VS Code's executable: the same file, or the same name when one of the
	 * two cannot be resolved (a renderer's /proc entries may belong to root when Chromium makes it undumpable).
	 */
	private async sameProgram(program: string, exe: string): Promise<boolean> {
		if (program === exe || program === process.execPath) return true;
		if (basename(program) !== basename(exe) && basename(program) !== basename(process.execPath)) return false;
		let resolved = program;
		try {
			resolved = await realpath(program);
		} catch {
			// A relative or vanished argv[0]: its name, which matched, decides.
		}
		return resolved === exe || basename(resolved) === basename(exe);
	}
}
