// Which processes in `/proc` belong to this VS Code, and which of them are renderers: for the Linux ThreadHost
// (src/extension/linuxThreads.ts). Pure, so the choice is tested with fixtures of real machines on Windows.
//
// Chromium forks every renderer from its zygote and then rewrites the renderer's argv area with one title
// (`SetProcessTitleFromCommandLine` after the fork in zygote_linux.cc, `setproctitle("-%s")`): `/proc/<pid>/cmdline`
// is then ONE string, the executable from `/proc/self/exe` and the arguments joined by spaces, with no NUL between
// them. `ps` prints both forms alike. Split at NUL only, argv[0] of a renderer is the whole title and `--type=renderer`
// is never an argument of its own, so no renderer is ever found.
//
// A renderer of this VS Code is told by its parents: renderer -> zygote(s) -> the main process, which is the first
// process up the chain without a `--type=` argument. The extension host is a child of the same main process (directly
// or through the unsandboxed zygote). That keeps out Chrome, a second VS Code and any other Electron app, also one on
// the same system Electron (Code OSS on Arch runs on /usr/lib/electronNN/electron like other packaged apps). Only when
// a chain cannot be read does the executable decide: `/proc/<pid>/exe` (not readable when Chromium made the process
// undumpable), else the start of the command line.
//
// To change the behavior, add a case to linuxProcesses.test.ts first.

/** A process as read from `/proc/<pid>/`: `cmdline` raw, the PPid and real uid of `status`, the `exe` link target. */
export interface ProcEntry {
	pid: number;
	ppid?: number;
	uid?: number;
	cmdline: string;
	exe?: string;
}

/** The extension host: its pid and parent, its uid, and the paths of its executable (realpath first). */
export interface HostIdentity {
	pid: number;
	ppid: number;
	uid?: number;
	exes: readonly string[];
}

/** A process of this VS Code, and whether it is a renderer. */
export interface VsCodeProcess {
	pid: number;
	renderer: boolean;
}

/** What one walk through `/proc` saw, for the report when no audio thread is found. */
export interface ProcessScan {
	/** Processes of this user. */
	processes: number;
	/** Of those, the ones with `--type=renderer`. */
	renderers: number;
	/** Of those, the renderers of this VS Code. */
	matched: number;
	/** VS Code's main process, found from the extension host's parents; undefined when the chain could not be read. */
	main?: number;
	/** The extension host's executable. */
	exe: string;
}

/** A chain longer than this is a loop or a misread: Chromium's is renderer, two zygotes, main. */
const MAX_DEPTH = 32;

const DELETED = ' (deleted)';

/** A path without the ` (deleted)` the kernel adds when the package was updated under a running process. */
function undeleted(path: string): string {
	return path.endsWith(DELETED) ? path.slice(0, -DELETED.length) : path;
}

/** The arguments of a raw `/proc/<pid>/cmdline`, for both forms: NUL-separated, or one title joined by spaces. */
export function cmdlineArgs(raw: string): string[] {
	const parts = raw.split('\0').filter(Boolean);
	return parts.length === 1 ? (parts[0] ?? '').split(' ').filter(Boolean) : parts;
}

function hasType(args: readonly string[]): boolean {
	return args.some((arg) => arg.startsWith('--type='));
}

export function isRendererCmdline(raw: string): boolean {
	return cmdlineArgs(raw).includes('--type=renderer');
}

/** Whether the command line starts with one of `exes`, as argv[0] or as the first word of a title (a path may hold spaces). */
export function startsWithExe(raw: string, exes: readonly string[]): boolean {
	const first = undeleted(raw.split('\0').find(Boolean) ?? '');
	return exes.some((exe) => first === exe || first.startsWith(`${exe} `));
}

/** The main process above `pid`: the first process up the chain, `pid` included, without a `--type=` argument. */
export function mainProcessOf(pid: number | undefined, byPid: ReadonlyMap<number, ProcEntry>): number | undefined {
	let current = pid;
	for (let depth = 0; current !== undefined && current > 0 && depth < MAX_DEPTH; depth++) {
		const entry = byPid.get(current);
		if (!entry) return undefined;
		if (!hasType(cmdlineArgs(entry.cmdline))) return current;
		current = entry.ppid;
	}
	return undefined;
}

/** Whether `entry` runs the extension host's executable, by its `exe` link where readable, else by its command line. */
function sameExecutable(entry: ProcEntry, exes: readonly string[]): boolean {
	if (entry.exe !== undefined) return exes.includes(undeleted(entry.exe));
	return startsWithExe(entry.cmdline, exes);
}

/** The processes of this VS Code among `entries`, and what the walk saw. */
export function findVsCode(entries: readonly ProcEntry[], host: HostIdentity): { found: VsCodeProcess[]; scan: ProcessScan } {
	const byPid = new Map(entries.map((entry) => [entry.pid, entry]));
	// Walked from the parent: an extension host started without `--type=` would otherwise be its own main process.
	const main = mainProcessOf(byPid.get(host.pid)?.ppid ?? host.ppid, byPid);
	const ours = entries.filter((entry) => host.uid === undefined || entry.uid === undefined || entry.uid === host.uid);
	const found: VsCodeProcess[] = [];
	let renderers = 0;
	for (const entry of ours) {
		const renderer = isRendererCmdline(entry.cmdline);
		if (renderer) renderers++;
		const above = mainProcessOf(entry.pid, byPid);
		const match = main !== undefined && above !== undefined ? above === main : sameExecutable(entry, host.exes);
		if (match) found.push({ pid: entry.pid, renderer });
	}
	return { found, scan: { processes: ours.length, renderers, matched: found.filter((p) => p.renderer).length, ...(main === undefined ? {} : { main }), exe: host.exes[0] ?? '' } };
}

/** The scan for a person, with how many matched renderers have an audio thread. */
export function scanLine(scan: ProcessScan, withAudio: number): string {
	const how = scan.main === undefined ? 'main process not found, matched by the executable' : `main process ${scan.main}`;
	return `scanned ${scan.processes} processes of this user: ${scan.renderers} with --type=renderer, ${scan.matched} of this VS Code (${how}), ${withAudio} of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host ${scan.exe}`;
}
