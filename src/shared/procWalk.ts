// The walk through `/proc` of the Linux ThreadHost (src/extension/linuxThreads.ts), over an injected reader, so every
// step is tested on Windows with fixtures of a real machine. The reader is plain Node `fs` on Linux
// (src/extension/linuxSystem.ts); it throws on a failed read, and the walk sorts the failures:
//
// - A process that ends during the walk makes its files fail with ENOENT or ESRCH. That is normal and only counted.
// - Any other failure (EACCES, EPERM, EIO...) is counted with the text of the first one, for the Output line.
// - The `exe` link of a renderer is often not readable (Chromium makes it undumpable): the choice goes on without it.
//
// When the walk ends with nothing of this VS Code, `walkProblem` names the first step that came back empty, so a run
// on a machine we cannot reach says where it broke.
//
// To change the behavior, add a case to procWalk.test.ts first.
import { isRendererCmdline, type ProcEntry } from './linuxProcesses.ts';
import { parseStatus } from './linuxFacts.ts';

/** Reads `/proc`. Each call throws on failure; `read` returns the whole file, whatever size `stat` reports. */
export interface ProcReader {
	list(path: string): Promise<string[]>;
	read(path: string): Promise<string>;
	readLink(path: string): Promise<string>;
}

/** What each step of one walk got. */
export interface WalkCount {
	/** Names listed in `/proc`. */
	listed: number;
	/** Of those, process ids (all digits). */
	pids: number;
	/** `cmdline` files read with text in them. */
	cmdlines: number;
	/** `cmdline` files read empty: kernel threads. */
	kernel: number;
	/** `status` files read. */
	statuses: number;
	/** Of those, the ones whose uid is the extension host's. */
	uidMatches: number;
	/** The uid of the first `status` read, to set beside the host's. */
	firstUid?: number;
	/** Processes that ended during the walk. */
	vanished: number;
	/** Reads that failed for another reason. */
	errors: number;
	/** The first of those, with its path. */
	firstError?: string;
	/** Listing `/proc` itself failed. */
	listError?: string;
}

/** A process id as `/proc` lists it: digits only. `self`, `thread-self`, `sys` and the rest are not processes. */
export function isPidName(name: string): boolean {
	return /^\d+$/.test(name);
}

function errorCode(error: unknown): string | undefined {
	const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
	return typeof code === 'string' ? code : undefined;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** A failure that means the process ended between the listing and the read. */
export function isVanished(error: unknown): boolean {
	const code = errorCode(error);
	return code === 'ENOENT' || code === 'ESRCH';
}

/** Reads `path`; a failure is counted and gives undefined. */
async function counted(count: WalkCount, path: string, read: () => Promise<string>): Promise<string | undefined> {
	try {
		return await read();
	} catch (error) {
		if (isVanished(error)) {
			count.vanished++;
		} else {
			count.errors++;
			count.firstError ??= `read ${path}: ${errorText(error)}`;
		}
		return undefined;
	}
}

/** One process: its entry, or undefined for a kernel thread or one that ended during the walk. */
async function entryOf(reader: ProcReader, pid: string, count: WalkCount, uid: number | undefined): Promise<ProcEntry | undefined> {
	const cmdline = await counted(count, `/proc/${pid}/cmdline`, () => reader.read(`/proc/${pid}/cmdline`));
	if (cmdline === undefined) return undefined;
	if (!cmdline) {
		count.kernel++;
		return undefined;
	}
	count.cmdlines++;
	const status = await counted(count, `/proc/${pid}/status`, () => reader.read(`/proc/${pid}/status`));
	const parsed: { uid?: number; ppid?: number } = status === undefined ? {} : parseStatus(status);
	if (status !== undefined) {
		count.statuses++;
		count.firstUid ??= parsed.uid;
		if (uid !== undefined && parsed.uid === uid) count.uidMatches++;
	}
	let exe: string | undefined;
	if (isRendererCmdline(cmdline)) {
		try {
			exe = await reader.readLink(`/proc/${pid}/exe`);
		} catch {
			// An undumpable renderer's link is not ours to read: the parent chain or the command line decides.
		}
	}
	return { pid: Number(pid), cmdline, ...(parsed.uid === undefined ? {} : { uid: parsed.uid }), ...(parsed.ppid === undefined ? {} : { ppid: parsed.ppid }), ...(exe === undefined ? {} : { exe }) };
}

/** Every process in `/proc` that could be read, and what each step got. `uid`: the extension host's, for the count. */
export async function walkProc(reader: ProcReader, uid: number | undefined): Promise<{ entries: ProcEntry[]; count: WalkCount }> {
	const count: WalkCount = { listed: 0, pids: 0, cmdlines: 0, kernel: 0, statuses: 0, uidMatches: 0, vanished: 0, errors: 0 };
	let names: string[] = [];
	try {
		names = await reader.list('/proc');
	} catch (error) {
		count.listError = `list /proc: ${errorText(error)}`;
	}
	count.listed = names.length;
	const entries: ProcEntry[] = [];
	for (const name of names.filter(isPidName)) {
		count.pids++;
		const entry = await entryOf(reader, name, count, uid);
		if (entry) entries.push(entry);
	}
	return { entries, count };
}

/** The counts of a walk for a person. */
export function walkLine(count: WalkCount, uid: number | undefined): string {
	const errors = count.errors ? `, ${count.errors} read errors (first: ${count.firstError})` : ', 0 read errors';
	return `/proc listed ${count.listed} entries, ${count.pids} pids, ${count.cmdlines} cmdlines (${count.kernel} kernel threads), ${count.statuses} statuses, ${count.uidMatches} with own uid ${uid ?? 'unknown'}, ${count.vanished} ended during the walk${errors}`;
}

/** The first step of the walk that came back empty, for a person; undefined when every step found something. */
export function walkProblem(count: WalkCount, uid: number | undefined): string | undefined {
	if (count.listError) return count.listError;
	if (!count.listed) return 'listing /proc gave 0 entries';
	if (!count.pids) return `listing /proc gave ${count.listed} entries, none of them a pid`;
	if (!count.cmdlines) return `no cmdline of ${count.pids} pids could be read${count.firstError ? ` (first error: ${count.firstError})` : ''}`;
	if (!count.statuses) return `no status of ${count.cmdlines} processes could be read${count.firstError ? ` (first error: ${count.firstError})` : ''}`;
	if (uid !== undefined && !count.uidMatches) return `own uid ${uid}; first status uid ${count.firstUid ?? 'not parsed'}: no status has the own uid`;
	return undefined;
}

/**
 * The whole of a file read in pieces until a read gives 0 bytes. `/proc` files report size 0 to `stat`, so a reader
 * that sizes its buffer from `stat` gets nothing; this one never asks.
 */
export async function readToEnd(readChunk: (buffer: Uint8Array) => Promise<number>, chunk = 64 * 1024): Promise<string> {
	const parts: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const buffer = new Uint8Array(chunk);
		const bytes = await readChunk(buffer);
		if (bytes <= 0) break;
		parts.push(buffer.subarray(0, bytes));
		total += bytes;
	}
	const whole = new Uint8Array(total);
	let at = 0;
	for (const part of parts) {
		whole.set(part, at);
		at += part.length;
	}
	return new TextDecoder().decode(whole);
}

/** The scan for a person: what was matched, then, when nothing of this VS Code has an audio thread, how the walk went. */
export function scanReport(matched: string, withAudio: number, count: WalkCount, uid: number | undefined): string {
	if (withAudio) return matched;
	const problem = walkProblem(count, uid);
	return `${matched}; ${problem ? `first empty step: ${problem}; ` : ''}${walkLine(count, uid)}`;
}
