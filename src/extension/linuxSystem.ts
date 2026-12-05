// The Linux side effects of the performance helper, kept thin: read a file, list a folder, find a tool on the PATH
// and run it with execFile (never a shell). Every answer is parsed by the pure functions of src/shared/linuxFacts.ts.
// A file or tool that is missing is a fact for the report, not an error, so these return undefined for it.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, open, readdir, readFile, readlink } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { type ProcReader, readToEnd } from '../shared/procWalk';

/** How long a tool may take: they answer in milliseconds, one that hangs is not waited for. */
const TOOL_MS = 4000;

/** The text of a file; undefined when it is missing or not readable (another user's process, a file the kernel lacks). */
export async function readText(path: string): Promise<string | undefined> {
	try {
		return await readFile(path, 'utf8');
	} catch {
		// Missing or not readable: the caller reports the fact as unknown.
		return undefined;
	}
}

/** The target of a symbolic link; undefined when it is missing or not readable (`/proc/<pid>/exe` of an undumpable process). */
export async function readLink(path: string): Promise<string | undefined> {
	try {
		return await readlink(path);
	} catch {
		// Missing or not ours to read: the caller decides without it.
		return undefined;
	}
}

/** The whole of a file, read until EOF whatever size `stat` reports (0 for every `/proc` file). Throws on failure. */
async function readWhole(path: string): Promise<string> {
	const handle = await open(path, 'r');
	try {
		return await readToEnd(async (buffer) => (await handle.read(buffer, 0, buffer.length, null)).bytesRead);
	} finally {
		await handle.close();
	}
}

/** `/proc` through plain Node `fs`, for src/shared/procWalk.ts, which counts every failure. */
export const procReader: ProcReader = { list: (path) => readdir(path), read: readWhole, readLink: (path) => readlink(path) };

/** The names in a folder; empty when it is missing or not readable. */
export async function list(path: string): Promise<string[]> {
	try {
		return await readdir(path);
	} catch {
		// Missing or not readable: nothing to list.
		return [];
	}
}

export async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		// Not there, or not ours to see: both mean no.
		return false;
	}
}

/** The folders searched for a tool: the PATH, then the standard ones, as a desktop launcher may give a short PATH. */
function searchPath(): string[] {
	return [...(process.env.PATH ?? '').split(delimiter), '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].filter(Boolean);
}

/** The full path of an executable tool, or undefined. */
export async function which(tool: string): Promise<string | undefined> {
	for (const dir of searchPath()) {
		const file = join(dir, tool);
		try {
			await access(file, constants.X_OK);
			return file;
		} catch {
			// Not in this folder: the next one.
		}
	}
	return undefined;
}

/** Runs a tool with execFile, no shell. Resolves with its stdout, or rejects with its stderr or error. */
export function run(file: string, args: readonly string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(file, [...args], { timeout: TOOL_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
			if (error) reject(new Error(String(stderr).trim() || error.message));
			else resolve(String(stdout));
		});
	});
}

/** A tool's stdout, or undefined when it is missing or fails: for facts only. */
export async function ask(tool: string, args: readonly string[]): Promise<string | undefined> {
	const file = await which(tool);
	if (!file) return undefined;
	try {
		return await run(file, args);
	} catch {
		// A tool that fails (no daemon to ask, no permission) leaves the fact unknown.
		return undefined;
	}
}
