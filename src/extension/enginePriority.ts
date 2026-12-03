// The renderer process that runs a playing song's engine page, raised to High priority so the music does not stutter
// when every core is busy (measured: 8 busy cores made the song tab drop slots of 50 ms at Normal, few at High).
//
// No API names the renderer of a webview. The renderers are under VS Code's main process, the parent of this
// extension host; the engine page spins a Worker of its own for a moment (the renderer's CPU time grows, its main
// thread and so the scheduler stay free), and the process whose CPU rate grew by far the most is the one. Chromium sets
// the class again on its own when a page is shown or hidden, so while a song plays the class is checked every few
// seconds and raised again. On Stop and on dispose the process gets back the priority it had. Nothing happens in a
// remote window: the renderer is on another machine than this extension host.
import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import * as vscode from 'vscode';
import { type CpuTimes, descendantTimes, isRendererCommand, parseProcStat, parsePsRows, parseWindowsRows, type ProcessRow, type Reading, spinner } from '../shared/processTimes';
import { changePriority, isRefused, PRIORITY_HIGH, priorityOf } from './processPriority';
import type { Session } from './session';

/** The Worker spins this long: its own thread, so the length costs the song nothing. */
const SPIN_MS = 700;
/** The page gets the message, spins, and the OS has counted it: the next reading waits this long. */
const SETTLE_MS = 250;
const CHECK_MS = 5000;
const TRIES = 3;
/** An engine not found is looked for again this much later, while it plays. */
const RETRY_MS = 15_000;

export const ENGINE_PRIORITY_SETTING = 'strdltn.engine.highPriority';

function run(command: string, args: string[]): Promise<string> {
	return new Promise((resolve, reject) => execFile(command, args, { windowsHide: true, timeout: 10_000 }, (error, stdout) => (error ? reject(error) : resolve(stdout))));
}

async function linuxRow(pid: string): Promise<ProcessRow | undefined> {
	try {
		const row = parseProcStat(await readFile(`/proc/${pid}/stat`, 'utf8'));
		return row && { ...row, renderer: isRendererCommand(await readFile(`/proc/${pid}/cmdline`, 'utf8')) };
	} catch {
		// The process ended between the listing and the read: it is no candidate.
		return undefined;
	}
}

async function linuxRows(): Promise<ProcessRow[]> {
	const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
	const rows = await Promise.all(pids.map(linuxRow));
	return rows.filter((row): row is ProcessRow => !!row);
}

const WINDOWS_QUERY = "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId, ($_.KernelModeTime + $_.UserModeTime), [int]($_.CommandLine -like '*--type=renderer*') }";

/** The CPU times of the renderer processes under VS Code's main process. */
async function cpuTimes(): Promise<CpuTimes> {
	const rows =
		process.platform === 'win32'
			? parseWindowsRows(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_QUERY]))
			: process.platform === 'linux'
				? await linuxRows()
				: parsePsRows(await run('ps', ['-A', '-o', 'pid=,ppid=,time=,command=']));
	return descendantTimes(rows, process.ppid);
}

async function read(): Promise<Reading> {
	const at = Date.now();
	return { times: await cpuTimes(), at };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class EnginePriority implements vscode.Disposable {
	/** The renderer of each engine page; null when it was looked for at `at` and not found. */
	private readonly pids = new WeakMap<Session, { pid: number | null; at: number }>();
	private retry: ReturnType<typeof setTimeout> | undefined;
	/** Each raised renderer and the priority it had before. */
	private raised = new Map<number, number>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private running = false;
	private again = false;
	private refused = false;
	private disposed = false;
	/** The playing engines the last run was for: a report that changes nothing of it (one per evaluation) does nothing. */
	private lastKey = '';
	private readonly listener: vscode.Disposable;

	constructor(
		private readonly output: vscode.OutputChannel,
		private readonly sessions: () => Iterable<Session>,
	) {
		this.listener = vscode.workspace.onDidChangeConfiguration((event) => event.affectsConfiguration(ENGINE_PRIORITY_SETTING) && this.follow());
	}

	private get enabled(): boolean {
		return !this.refused && !this.disposed && vscode.env.remoteName === undefined && vscode.workspace.getConfiguration().get<boolean>(ENGINE_PRIORITY_SETTING, false);
	}

	/** Something played or stopped: the engines that play now get their renderer at High, the others what they had. */
	follow(): void {
		if (this.key() === this.lastKey) return;
		if (this.running) {
			this.again = true;
			return;
		}
		this.running = true;
		void this.apply()
			.catch((error: unknown) => this.output.appendLine(`engine priority: ${String(error)}`))
			.finally(() => {
				this.running = false;
				if (this.again && !this.disposed) {
					this.again = false;
					this.follow();
				}
			});
	}

	/** A page loaded again may be in another renderer: it is looked for again on its next play. */
	forget(session: Session): void {
		this.pids.delete(session);
	}

	/** For the integration test: the raised renderers and their priority now. */
	state(): { pid: number; priority: number | undefined }[] {
		return [...this.raised.keys()].map((pid) => ({ pid, priority: priorityOf(pid) }));
	}

	dispose(): void {
		this.disposed = true;
		this.listener.dispose();
		clearInterval(this.timer);
		clearTimeout(this.retry);
		for (const pid of this.raised.keys()) this.restore(pid);
		this.raised.clear();
	}

	/** Which engines play now, and whether the feature is on: what a run depends on. */
	private key(): string {
		if (!this.enabled) return 'off';
		return [...this.sessions()]
			.filter((s) => s.started && s.ready)
			.map((s) => s.document.uri.toString() + s.mode)
			.sort()
			.join(' ');
	}

	private async apply(): Promise<void> {
		this.lastKey = this.key();
		const want = new Set<number>();
		if (this.enabled) {
			const playing = [...this.sessions()].filter((s) => s.started && s.ready);
			for (const session of playing) {
				// A renderer that crashed is gone: its page, loaded again, is looked for again. Reading the whole process
				// list here instead costs a second of CPU (WMI on Windows), and this runs on every play and stop.
				const known = this.pids.get(session)?.pid;
				if (known && priorityOf(known) === undefined) this.forget(session);
				const pid = await this.pidOf(session);
				// The song may have stopped while its process was looked for.
				if (pid && session.started) want.add(pid);
			}
		}
		if (this.disposed) return;
		for (const pid of [...this.raised.keys()]) if (!want.has(pid)) this.restore(pid);
		for (const pid of want) if (!this.raised.has(pid)) this.raise(pid);
		clearInterval(this.timer);
		this.timer = this.raised.size ? setInterval(() => this.check(), CHECK_MS) : undefined;
		clearTimeout(this.retry);
		const missing = [...this.sessions()].some((s) => s.started && s.ready && this.pids.get(s)?.pid === null);
		this.retry = missing && this.enabled ? setTimeout(() => this.lookAgain(), RETRY_MS) : undefined;
	}

	/** A run for an engine not found yet, though nothing changed. */
	private lookAgain(): void {
		this.lastKey = '';
		this.follow();
	}

	/** Raises again every renderer that Chromium set back. */
	private check(): void {
		for (const pid of [...this.raised.keys()]) {
			const now = priorityOf(pid);
			if (now === undefined) this.raised.delete(pid);
			else if (now !== PRIORITY_HIGH) this.raise(pid);
		}
	}

	private raise(pid: number): void {
		try {
			const before = changePriority(pid, PRIORITY_HIGH);
			if (!this.raised.has(pid)) this.raised.set(pid, before);
		} catch (error) {
			this.raised.delete(pid);
			if (!isRefused(error)) return this.output.appendLine(`engine priority: process ${pid}: ${String(error)}`);
			// macOS and Linux without the right to raise: say it once and stop trying.
			this.refused = true;
			this.output.appendLine(`engine priority: not allowed to raise process ${pid} (${String(error)}); ${ENGINE_PRIORITY_SETTING} does nothing here`);
		}
	}

	private restore(pid: number): void {
		const before = this.raised.get(pid);
		this.raised.delete(pid);
		if (before === undefined) return;
		try {
			changePriority(pid, before);
		} catch (error) {
			this.output.appendLine(`engine priority: process ${pid} not set back (${String(error)}); it may have ended`);
		}
	}

	private async pidOf(session: Session): Promise<number | null> {
		const known = this.pids.get(session);
		if (known && (known.pid !== null || Date.now() - known.at < RETRY_MS)) return known.pid;
		// A page that is still starting its song is busy in bursts, so one spin may not stand out: a few tries.
		// The same process has to win two spins in a row: on a busy machine another renderer (the workbench while typing,
		// a view that draws) can grow in one interval by chance, and the wrong one was raised once (measured).
		let pid: number | undefined;
		for (let attempt = 1; attempt <= TRIES && pid === undefined && !this.disposed && session.started; attempt++) {
			const first = await this.findSpinner(session);
			if (first !== undefined && (await this.findSpinner(session)) === first) pid = first;
		}
		this.pids.set(session, { pid: pid ?? null, at: Date.now() });
		const song = vscode.workspace.asRelativePath(session.document.uri);
		this.output.appendLine(pid ? `engine priority: the engine of ${song} runs in process ${pid}` : `engine priority: the engine of ${song} was not found in ${TRIES} tries`);
		return pid ?? null;
	}

	private async findSpinner(session: Session): Promise<number | undefined> {
		const before = await read();
		await sleep(SPIN_MS + SETTLE_MS);
		const quiet = await read();
		// The page may have closed while the host read the processes.
		if (this.disposed || ![...this.sessions()].includes(session)) return undefined;
		session.post({ type: 'spin', ms: SPIN_MS });
		await sleep(SPIN_MS + SETTLE_MS);
		return spinner(before, quiet, await read(), SPIN_MS / 4);
	}
}
