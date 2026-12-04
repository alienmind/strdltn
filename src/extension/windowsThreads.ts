// The Windows calls behind src/extension/audioThread.ts, through the downloaded Koffi binary: the named threads of the
// processes under one parent, and setting the priority of one thread. In this process, with no PowerShell and no
// child process, so a locked-down machine that blocks scripts still runs it. A snapshot of every process and thread
// took 64 ms on an 8 core machine with 505 processes (measured); it runs once per song that starts.
import type { NamedThread } from '../shared/audioThread';

/** The part of Koffi's native module used here. Its own types do not come with the binary. */
interface Koffi {
	load(path: string): { func(signature: string): (...args: unknown[]) => unknown };
	struct(name: string, fields: Record<string, unknown>): unknown;
	array(type: string, length: number, hint: string): unknown;
	sizeof(type: unknown): number;
	decode(pointer: unknown, type: string, length: number): string;
}

/** OpenThread rights: read the name, set the priority. */
const THREAD_QUERY_LIMITED_INFORMATION = 0x0800;
const THREAD_SET_INFORMATION = 0x0020;
const TH32CS_SNAPPROCESS_AND_THREAD = 0x2 | 0x4;
/** GetThreadPriority's answer for a thread it could not read. */
const PRIORITY_ERROR = 0x7fffffff;

type Call = (...args: unknown[]) => unknown;

export class WindowsThreads {
	private readonly koffi: Koffi;
	private readonly processEntry: unknown;
	private readonly threadEntry: unknown;
	private readonly call: Record<string, Call>;

	/** Loads the binary at `binary`. Throws when it does not load: a wrong file, or another platform. */
	constructor(binary: string) {
		// A runtime path: the binary is downloaded, not bundled.
		this.koffi = require(binary) as Koffi;
		const k = this.koffi;
		this.processEntry = k.struct('PROCESSENTRY32W', {
			dwSize: 'uint32',
			cntUsage: 'uint32',
			th32ProcessID: 'uint32',
			th32DefaultHeapID: 'uintptr',
			th32ModuleID: 'uint32',
			cntThreads: 'uint32',
			th32ParentProcessID: 'uint32',
			pcPriClassBase: 'int32',
			dwFlags: 'uint32',
			szExeFile: k.array('char16', 260, 'String'),
		});
		this.threadEntry = k.struct('THREADENTRY32', { dwSize: 'uint32', cntUsage: 'uint32', th32ThreadID: 'uint32', th32OwnerProcessID: 'uint32', tpBasePri: 'int32', tpDeltaPri: 'int32', dwFlags: 'uint32' });
		const kernel = k.load('kernel32.dll');
		this.call = Object.fromEntries(
			Object.entries({
				snapshot: 'void *CreateToolhelp32Snapshot(uint32 flags, uint32 pid)',
				firstProcess: 'bool Process32FirstW(void *snap, _Inout_ PROCESSENTRY32W *entry)',
				nextProcess: 'bool Process32NextW(void *snap, _Inout_ PROCESSENTRY32W *entry)',
				firstThread: 'bool Thread32First(void *snap, _Inout_ THREADENTRY32 *entry)',
				nextThread: 'bool Thread32Next(void *snap, _Inout_ THREADENTRY32 *entry)',
				close: 'bool CloseHandle(void *handle)',
				openThread: 'void *OpenThread(uint32 access, bool inherit, uint32 id)',
				describe: 'int32 GetThreadDescription(void *thread, _Out_ void **text)',
				free: 'void *LocalFree(void *memory)',
				getPriority: 'int GetThreadPriority(void *thread)',
				setPriority: 'bool SetThreadPriority(void *thread, int priority)',
			}).map(([name, signature]) => [name, kernel.func(signature)]),
		);
	}

	/** The threads of every process whose parent is `parent`, with their names. A thread that ended meanwhile is left out. */
	childThreads(parent: number): NamedThread[] {
		const { children, threads } = this.snapshot(parent);
		const named: NamedThread[] = [];
		for (const { pid, tid } of threads) {
			if (!children.has(pid)) continue;
			const name = this.nameOf(tid);
			if (name !== undefined) named.push({ pid, tid, name });
		}
		return named;
	}

	/** Sets the priority of thread `tid`; returns the one it had and the one it has now, or undefined when it cannot be opened. */
	setPriority(tid: number, priority: number): { before: number; after: number } | undefined {
		const handle = this.call.openThread!(THREAD_SET_INFORMATION | THREAD_QUERY_LIMITED_INFORMATION, false, tid);
		if (!handle) return undefined;
		try {
			const before = this.call.getPriority!(handle) as number;
			this.call.setPriority!(handle, priority);
			const after = this.call.getPriority!(handle) as number;
			return before === PRIORITY_ERROR ? undefined : { before, after };
		} finally {
			this.call.close!(handle);
		}
	}

	/** The priority of thread `tid` now, read only; undefined when it cannot be opened or read. */
	priorityOf(tid: number): number | undefined {
		const handle = this.call.openThread!(THREAD_QUERY_LIMITED_INFORMATION, false, tid);
		if (!handle) return undefined;
		try {
			const priority = this.call.getPriority!(handle) as number;
			return priority === PRIORITY_ERROR ? undefined : priority;
		} finally {
			this.call.close!(handle);
		}
	}

	private snapshot(parent: number): { children: Set<number>; threads: { pid: number; tid: number }[] } {
		const snap = this.call.snapshot!(TH32CS_SNAPPROCESS_AND_THREAD, 0);
		try {
			const children = new Set<number>();
			const process = { dwSize: this.koffi.sizeof(this.processEntry) } as { dwSize: number; th32ProcessID?: number; th32ParentProcessID?: number };
			for (let ok = this.call.firstProcess!(snap, process); ok; ok = this.call.nextProcess!(snap, process)) {
				if (process.th32ParentProcessID === parent && process.th32ProcessID) children.add(process.th32ProcessID);
			}
			const threads: { pid: number; tid: number }[] = [];
			const thread = { dwSize: this.koffi.sizeof(this.threadEntry) } as { dwSize: number; th32ThreadID?: number; th32OwnerProcessID?: number };
			for (let ok = this.call.firstThread!(snap, thread); ok; ok = this.call.nextThread!(snap, thread)) {
				if (thread.th32ThreadID && thread.th32OwnerProcessID) threads.push({ pid: thread.th32OwnerProcessID, tid: thread.th32ThreadID });
			}
			return { children, threads };
		} finally {
			this.call.close!(snap);
		}
	}

	private nameOf(tid: number): string | undefined {
		const handle = this.call.openThread!(THREAD_QUERY_LIMITED_INFORMATION, false, tid);
		if (!handle) return undefined;
		const text: unknown[] = [null];
		try {
			if ((this.call.describe!(handle, text) as number) < 0 || !text[0]) return '';
			return this.koffi.decode(text[0], 'char16', -1);
		} finally {
			if (text[0]) this.call.free!(text[0]);
			this.call.close!(handle);
		}
	}
}
