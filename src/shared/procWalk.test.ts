// Cases for procWalk.ts, with a `/proc` shaped like the maintainer's Linux PC (Code OSS 1.138 on the system Electron 42
// of CachyOS): `status` with tab-separated fields, renderers whose `cmdline` is one string and whose `exe` link is
// not readable, kernel threads with an empty `cmdline`, root's processes, and a process that ends during the walk.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findVsCode, type HostIdentity, scanLine } from './linuxProcesses.ts';
import { isPidName, isVanished, type ProcReader, readToEnd, scanReport, walkLine, walkProc, walkProblem } from './procWalk.ts';

const ELECTRON = '/usr/lib/electron42/electron';
const RENDERER = `${ELECTRON} --type=renderer --enable-crash-reporter=076e02ef-c4,no_channel --user-data-dir=/home/famil/.config/Code - OSS\0`;
const HOST: HostIdentity = { pid: 2096, ppid: 1991, uid: 1000, exes: [ELECTRON] };

/** A `status` as the kernel writes it: a tab after each colon and between the four uids. */
function status(name: string, ppid: number, uid: number): string {
	return `Name:\t${name}\nUmask:\t0022\nState:\tS (sleeping)\nTgid:\t1\nNgid:\t0\nPid:\t1\nPPid:\t${ppid}\nTracerPid:\t0\nUid:\t${uid}\t${uid}\t${uid}\t${uid}\nGid:\t${uid}\t${uid}\t${uid}\t${uid}\nFDSize:\t128\nGroups:\t998 1000 \n`;
}

function failure(code: string, message: string): Error {
	return Object.assign(new Error(message), { code });
}

/** The processes of the machine: pid -> [cmdline, PPid, uid, exe link or undefined when it is not readable]. */
const MACHINE: Record<string, [string, number, number, string | undefined]> = {
	1: ['/sbin/init\0splash\0', 0, 0, undefined],
	2: ['', 0, 0, undefined],
	923: ['/usr/lib/systemd/systemd\0--user\0', 1, 1000, '/usr/lib/systemd/systemd'],
	1991: [`${ELECTRON}\0/usr/lib/code/code.mjs\0`, 923, 1000, ELECTRON],
	1995: [`${ELECTRON}\0--type=zygote\0`, 1991, 1000, ELECTRON],
	1997: [`${ELECTRON} --type=zygote\0`, 1995, 1000, ELECTRON],
	2073: [RENDERER, 1997, 1000, undefined],
	2096: [`${ELECTRON}\0--type=utility\0--utility-sub-type=node.mojom.NodeService\0`, 1991, 1000, ELECTRON],
	8548: [RENDERER, 1997, 1000, undefined],
	9693: [RENDERER, 1997, 1000, undefined],
};

/** `/proc` of the machine, with `extra` listed names and `fail` reads that throw. */
function machine(options: { extra?: string[]; fail?: Record<string, Error>; list?: () => Promise<string[]> } = {}): ProcReader {
	const names = ['1', '2', 'self', 'thread-self', 'sys', 'cpuinfo', ...Object.keys(MACHINE).filter((pid) => pid !== '1' && pid !== '2'), ...(options.extra ?? [])];
	const file = (path: string): [string, string] => {
		const match = /^\/proc\/(\d+)\/(\w+)$/.exec(path);
		return [match?.[1] ?? '', match?.[2] ?? ''];
	};
	return {
		list: options.list ?? (async () => names),
		read: async (path) => {
			const error = options.fail?.[path];
			if (error) throw error;
			const [pid, name] = file(path);
			const proc = MACHINE[pid];
			if (!proc) throw failure('ENOENT', `ENOENT: no such file or directory, open '${path}'`);
			if (name === 'cmdline') return proc[0];
			if (name === 'status') return status(`p${pid}`, proc[1], proc[2]);
			throw failure('ENOENT', `ENOENT: no such file or directory, open '${path}'`);
		},
		readLink: async (path) => {
			const exe = MACHINE[file(path)[0]]?.[3];
			if (exe === undefined) throw failure('EACCES', `EACCES: permission denied, readlink '${path}'`);
			return exe;
		},
	};
}

test('isPidName takes the digits of a process and nothing else in /proc', () => {
	for (const name of ['1', '1991', '9693']) assert.equal(isPidName(name), true, name);
	for (const name of ['self', 'thread-self', 'sys', 'd', 'dd', '12a', '']) assert.equal(isPidName(name), false, name);
});

test('the walk finds the renderers of this VS Code on the maintainer machine', async () => {
	const { entries, count } = await walkProc(machine(), 1000);
	const found = findVsCode(entries, HOST).found;
	assert.deepEqual(found.filter((p) => p.renderer).map((p) => p.pid), [2073, 8548, 9693]);
	assert.equal(findVsCode(entries, HOST).scan.main, 1991);
	assert.deepEqual(count, { listed: 14, pids: 10, cmdlines: 9, kernel: 1, statuses: 9, uidMatches: 8, firstUid: 0, vanished: 0, errors: 0 });
});

test('the walk reads the tab-separated status: uid and parent', async () => {
	const { entries } = await walkProc(machine(), 1000);
	const renderer = entries.find((e) => e.pid === 8548);
	assert.deepEqual(renderer, { pid: 8548, cmdline: RENDERER, uid: 1000, ppid: 1997 });
});

test('a process that ends during the walk is counted, not an error', async () => {
	const { entries, count } = await walkProc(machine({ extra: ['12345'] }), 1000);
	assert.equal(entries.length, 9);
	assert.equal(count.vanished, 1);
	assert.equal(count.errors, 0);
	assert.equal(isVanished(failure('ESRCH', 'ESRCH: no such process')), true);
	assert.equal(isVanished(failure('EACCES', 'EACCES: permission denied')), false);
});

test('a read that fails for another reason is counted with its text', async () => {
	const fail = { '/proc/1991/status': failure('EACCES', "EACCES: permission denied, open '/proc/1991/status'") };
	const { entries, count } = await walkProc(machine({ fail }), 1000);
	assert.equal(count.errors, 1);
	assert.equal(count.firstError, "read /proc/1991/status: EACCES: permission denied, open '/proc/1991/status'");
	assert.deepEqual(entries.find((e) => e.pid === 1991), { pid: 1991, cmdline: `${ELECTRON}\0/usr/lib/code/code.mjs\0` });
});

test('walkProblem names the first step that came back empty', async () => {
	const none = async () => [];
	const listFails = async () => {
		throw failure('EACCES', "EACCES: permission denied, scandir '/proc'");
	};
	const allFail = Object.fromEntries(Object.keys(MACHINE).flatMap((pid) => [`/proc/${pid}/cmdline`, `/proc/${pid}/status`]).map((path) => [path, failure('EIO', `EIO: i/o error, open '${path}'`)]));
	const statusFails = Object.fromEntries(Object.keys(MACHINE).map((pid) => [`/proc/${pid}/status`, failure('EACCES', `EACCES: permission denied, open '/proc/${pid}/status'`)]));
	const problem = async (reader: ProcReader, uid: number | undefined) => walkProblem((await walkProc(reader, uid)).count, uid);
	assert.equal(await problem(machine({ list: listFails }), 1000), "list /proc: EACCES: permission denied, scandir '/proc'");
	assert.equal(await problem(machine({ list: none }), 1000), 'listing /proc gave 0 entries');
	assert.equal(await problem(machine({ list: async () => ['self', 'sys', 'cpuinfo'] }), 1000), 'listing /proc gave 3 entries, none of them a pid');
	assert.equal(await problem(machine({ fail: allFail }), 1000), "no cmdline of 10 pids could be read (first error: read /proc/1/cmdline: EIO: i/o error, open '/proc/1/cmdline')");
	assert.equal(await problem(machine({ fail: statusFails }), 1000), "no status of 9 processes could be read (first error: read /proc/1/status: EACCES: permission denied, open '/proc/1/status')");
	assert.equal(await problem(machine(), 1001), 'own uid 1001; first status uid 0: no status has the own uid');
	assert.equal(await problem(machine(), 1000), undefined);
});

test('a pid filter that takes no pid shows as the first empty step', async () => {
	// /^d+$/ (a lost backslash) takes no pid but "d": the scan sees 0 processes, and this line says why.
	const { count } = await walkProc(machine({ list: async () => ['self', 'sys', 'd'] }), 1000);
	assert.equal(walkProblem(count, 1000), 'listing /proc gave 3 entries, none of them a pid');
});

test('scanReport adds the walk only when no audio thread was found', async () => {
	const { entries, count } = await walkProc(machine(), 1000);
	const { scan } = findVsCode(entries, HOST);
	assert.equal(scanReport(scanLine(scan, 2), 2, count, 1000), scanLine(scan, 2));
	assert.equal(
		scanReport(scanLine(scan, 0), 0, count, 1000),
		'scanned 8 processes of this user: 3 with --type=renderer, 3 of this VS Code (main process 1991), 0 of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host /usr/lib/electron42/electron; /proc listed 14 entries, 10 pids, 9 cmdlines (1 kernel threads), 9 statuses, 8 with own uid 1000, 0 ended during the walk, 0 read errors',
	);
	const empty = await walkProc(machine({ list: async () => ['self', 'sys'] }), 1000);
	const nothing = findVsCode(empty.entries, HOST).scan;
	assert.equal(
		scanReport(scanLine(nothing, 0), 0, empty.count, 1000),
		'scanned 0 processes of this user: 0 with --type=renderer, 0 of this VS Code (main process not found, matched by the executable), 0 of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host /usr/lib/electron42/electron; first empty step: listing /proc gave 2 entries, none of them a pid; /proc listed 2 entries, 0 pids, 0 cmdlines (0 kernel threads), 0 statuses, 0 with own uid 1000, 0 ended during the walk, 0 read errors',
	);
	assert.match(walkLine({ ...count, errors: 2, firstError: 'read /proc/7/status: EIO' }, undefined), /with own uid unknown, 0 ended during the walk, 2 read errors \(first: read \/proc\/7\/status: EIO\)$/);
});

test('readToEnd reads a /proc file whose stat size is 0, in pieces, to the end', async () => {
	// The reader is never told a size: like `/proc`, the file only says how much each read gave.
	const text = status('code', 1991, 1000);
	const bytes = new TextEncoder().encode(text);
	let at = 0;
	const read = async (buffer: Uint8Array) => {
		const n = Math.min(buffer.length, bytes.length - at);
		buffer.set(bytes.subarray(at, at + n));
		at += n;
		return n;
	};
	assert.equal(await readToEnd(read, 16), text);
	assert.equal(await readToEnd(async () => 0), '');
});
