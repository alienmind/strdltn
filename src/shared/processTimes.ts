// CPU times of the processes under VS Code's main process, read from the OS, to find which renderer runs a song's
// engine page: the page spins for a moment, and the process whose CPU time grew by that much is the one
// (src/extension/enginePriority.ts). No API of VS Code or Electron names the renderer of a webview. On Windows and
// macOS the renderers are children of the main process; on Linux they are forked from Chromium's zygote, one level
// further down, so every descendant counts.

/** CPU time (kernel + user) per process id, in ms. */
export type CpuTimes = Map<number, number>;

/** One process of the OS's list: its parent, its CPU time in ms, and whether it is a Chromium renderer. */
export interface ProcessRow {
	pid: number;
	ppid: number;
	ms: number;
	/** Its command line has `--type=renderer`. The GPU and utility processes are no candidates. */
	renderer?: boolean;
}

const RENDERER = '--type=renderer';

/** Whether a command line (also `/proc/<pid>/cmdline`, NUL separated) is a Chromium renderer's. */
export function isRendererCommand(command: string): boolean {
	return command.includes(RENDERER);
}

/** Lines `<pid> <ppid> <kernel+user in 100 ns units> <1 for a renderer, else 0>`, as enginePriority.ts asks PowerShell. */
export function parseWindowsRows(text: string): ProcessRow[] {
	const rows: ProcessRow[] = [];
	for (const line of text.split(/\r?\n/)) {
		const [pid, ppid, ticks, renderer] = line.trim().split(/\s+/).map(Number);
		if (pid === undefined || ppid === undefined || ticks === undefined || !Number.isFinite(pid + ppid + ticks)) continue;
		rows.push({ pid, ppid, ms: ticks / 10_000, renderer: renderer === 1 });
	}
	return rows;
}

/** `[[dd-]hh:]mm:ss[.cc]` of `ps -o time=` in ms. */
export function psTimeMs(text: string): number | undefined {
	const match = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(text.trim());
	if (!match) return undefined;
	const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = match;
	return (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000;
}

/** Lines of `ps -A -o pid=,ppid=,time=,command=` (macOS: the time has hundredths of a second). */
export function parsePsRows(text: string): ProcessRow[] {
	const rows: ProcessRow[] = [];
	for (const line of text.split(/\r?\n/)) {
		const [pid, ppid, time, ...command] = line.trim().split(/\s+/);
		const ms = time === undefined ? undefined : psTimeMs(time);
		if (ms === undefined || !Number.isFinite(Number(pid) + Number(ppid))) continue;
		rows.push({ pid: Number(pid), ppid: Number(ppid), ms, renderer: isRendererCommand(command.join(' ')) });
	}
	return rows;
}

/**
 * One `/proc/<pid>/stat` of Linux: `pid (comm) state ppid ...`, utime and stime the 14th and 15th fields in clock
 * ticks of `hz` a second. The name may hold spaces and brackets, so the fields are counted after the last `)`.
 */
export function parseProcStat(text: string, hz = 100): ProcessRow | undefined {
	const close = text.lastIndexOf(')');
	const pid = Number(text.slice(0, text.indexOf('(')).trim());
	const fields = text.slice(close + 2).trim().split(/\s+/);
	const [ppid, utime, stime] = [fields[1], fields[11], fields[12]].map(Number);
	if (close < 0 || ppid === undefined || utime === undefined || stime === undefined || !Number.isFinite(pid + ppid + utime + stime)) return undefined;
	return { pid, ppid, ms: ((utime + stime) * 1000) / hz };
}

/** The CPU times of the renderers under `root`, at any depth (a row that does not say counts). */
export function descendantTimes(rows: readonly ProcessRow[], root: number): CpuTimes {
	const children = new Map<number, ProcessRow[]>();
	for (const row of rows) children.set(row.ppid, [...(children.get(row.ppid) ?? []), row]);
	const out: CpuTimes = new Map();
	const walk = (parent: number) => {
		for (const row of children.get(parent) ?? []) {
			if (out.has(row.pid) || row.pid === root) continue;
			if (row.renderer !== false) out.set(row.pid, row.ms);
			walk(row.pid);
		}
	};
	walk(root);
	return out;
}

/** One reading: the CPU times, and when the reading began (ms of any clock). */
export interface Reading {
	times: CpuTimes;
	at: number;
}

/**
 * The process that spun: three readings, a quiet interval from `before` to `quiet` and the spin from `quiet` to
 * `spun`. A playing engine and the GPU process are busy anyway, so each process is judged by how much more CPU it
 * used a second during the spin than before it. The one whose rate grew by at least `minRate` (ms of CPU a second),
 * and by half again as much as any other, is the one; else undefined. On a busy machine (typing, other views drawing)
 * the runner-up grows too, so a stricter margin missed the engine (measured).
 */
export function spinner(before: Reading, quiet: Reading, spun: Reading, minRate: number): number | undefined {
	const rate = (from: Reading, to: Reading, pid: number) => ((to.times.get(pid) ?? 0) - (from.times.get(pid) ?? 0)) / Math.max(1, (to.at - from.at) / 1000);
	const grown = [...spun.times.keys()]
		.filter((pid) => before.times.has(pid) && quiet.times.has(pid))
		.map((pid) => ({ pid, growth: rate(quiet, spun, pid) - rate(before, quiet, pid) }))
		.sort((x, y) => y.growth - x.growth);
	const [first, second] = grown;
	if (!first || first.growth < minRate) return undefined;
	if (second && second.growth * 1.5 > first.growth) return undefined;
	return first.pid;
}
