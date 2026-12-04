// Cases for linuxProcesses.ts, with the process tree of the maintainer's Linux PC (Code OSS 1.138 on the system
// Electron 42 of CachyOS, read with `ps` and `/proc` while a song played) and of VS Code's own Linux build.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cmdlineArgs, findVsCode, type HostIdentity, isRendererCmdline, mainProcessOf, type ProcEntry, scanLine, startsWithExe } from './linuxProcesses.ts';

const ELECTRON = '/usr/lib/electron42/electron';
const CHROME = '/opt/google/chrome/chrome';

/** A process started by exec: its arguments separated by NUL, as the kernel keeps them. */
function exec(pid: number, ppid: number, args: string[], exe = args[0]): ProcEntry {
	return { pid, ppid, uid: 1000, cmdline: `${args.join('\0')}\0`, ...(exe ? { exe } : {}) };
}

/** A process forked from a zygote: Chromium's title, the arguments joined by spaces in one string. */
function forked(pid: number, ppid: number, args: string[], exe = args[0]): ProcEntry {
	return { pid, ppid, uid: 1000, cmdline: `${args.join(' ')}\0`, ...(exe ? { exe } : {}) };
}

const RENDERER = ['--type=renderer', '--enable-crash-reporter=076e02ef-c4,no_channel', '--user-data-dir=/home/famil/.config/Code - OSS'];

/** The maintainer's PC: main 1991, zygotes 1994, 1995, 1997, renderers under 1997, the extension host 2096. */
const CODE_OSS: ProcEntry[] = [
	exec(923, 1, ['/usr/lib/systemd/systemd', '--user']),
	exec(1991, 923, [ELECTRON, '/usr/lib/code/code.mjs']),
	exec(1994, 1991, [ELECTRON, '--type=zygote', '--no-zygote-sandbox']),
	exec(1995, 1991, [ELECTRON, '--type=zygote']),
	forked(1997, 1995, [ELECTRON, '--type=zygote']),
	forked(2030, 1994, [ELECTRON, '--type=gpu-process', '--ozone-platform=wayland']),
	exec(2036, 1991, [ELECTRON, '--type=utility', '--utility-sub-type=network.mojom.NetworkService']),
	forked(2073, 1997, [ELECTRON, ...RENDERER]),
	exec(2096, 1991, [ELECTRON, '--type=utility', '--utility-sub-type=node.mojom.NodeService']),
	exec(2153, 2096, [ELECTRON, '/usr/lib/code/node_modules.asar.unpacked/@github/copilot-linux-x64/index.js', '--headless']),
	exec(2969, 1991, [ELECTRON, '--type=utility', '--utility-sub-type=audio.mojom.AudioService']),
	forked(8548, 1997, [ELECTRON, ...RENDERER]),
	forked(9693, 1997, [ELECTRON, ...RENDERER]),
];

const CODE_OSS_HOST: HostIdentity = { pid: 2096, ppid: 1991, uid: 1000, exes: [ELECTRON] };

/** Chrome on the same machine: its own main process, zygotes and renderers. */
const CHROME_TREE: ProcEntry[] = [
	exec(3000, 923, [CHROME]),
	exec(3005, 3000, [CHROME, '--type=zygote', '--no-zygote-sandbox']),
	exec(3006, 3000, [CHROME, '--type=zygote']),
	forked(3008, 3006, [CHROME, '--type=zygote']),
	forked(3100, 3008, [CHROME, '--type=renderer', '--lang=en-US']),
];

/** Another app on the same system Electron, as Arch packages them: the same executable, another main process. */
const OTHER_APP: ProcEntry[] = [
	exec(4000, 923, [ELECTRON, '/usr/lib/element/app.asar']),
	exec(4002, 4000, [ELECTRON, '--type=zygote']),
	forked(4004, 4002, [ELECTRON, '--type=zygote']),
	forked(4100, 4004, [ELECTRON, '--type=renderer', '--app-path=/usr/lib/element/app.asar']),
];

const renderers = (entries: ProcEntry[], host: HostIdentity) => findVsCode(entries, host).found.filter((p) => p.renderer).map((p) => p.pid);

test('cmdlineArgs reads both forms of /proc/<pid>/cmdline', () => {
	assert.deepEqual(cmdlineArgs(`${ELECTRON}\0--type=zygote\0`), [ELECTRON, '--type=zygote']);
	assert.deepEqual(cmdlineArgs(`${ELECTRON} --type=renderer --lang=en-US\0\0\0`), [ELECTRON, '--type=renderer', '--lang=en-US']);
	assert.equal(isRendererCmdline(`${ELECTRON} --type=renderer --enable-crash-reporter=076e02ef-c4\0`), true);
	assert.equal(isRendererCmdline(`${ELECTRON}\0--type=utility\0`), false);
});

test('a renderer title is one string: split at NUL alone, argv[0] is the whole title and --type=renderer no argument', () => {
	const raw = CODE_OSS.find((e) => e.pid === 8548)?.cmdline ?? '';
	const atNul = raw.split('\0');
	assert.equal(atNul.includes('--type=renderer'), false);
	assert.notEqual(atNul[0], ELECTRON);
});

test('startsWithExe takes argv[0] or the first word of a title, also a path with spaces and a deleted file', () => {
	assert.equal(startsWithExe(`${ELECTRON}\0--type=zygote\0`, [ELECTRON]), true);
	assert.equal(startsWithExe(`${ELECTRON} --type=renderer\0`, [ELECTRON]), true);
	assert.equal(startsWithExe('/opt/My Code/code --type=renderer\0', ['/opt/My Code/code']), true);
	assert.equal(startsWithExe(`${ELECTRON} (deleted)\0--type=zygote\0`, [ELECTRON]), true);
	assert.equal(startsWithExe(`${ELECTRON}42 --type=renderer\0`, [ELECTRON]), false);
	assert.equal(startsWithExe(`${CHROME} --type=renderer\0`, [ELECTRON]), false);
});

test('mainProcessOf walks a renderer up through two zygotes to the main process', () => {
	const byPid = new Map(CODE_OSS.map((e) => [e.pid, e]));
	assert.equal(mainProcessOf(8548, byPid), 1991);
	assert.equal(mainProcessOf(2096, byPid), 1991);
	assert.equal(mainProcessOf(1991, byPid), 1991);
	assert.equal(mainProcessOf(12345, byPid), undefined);
	const loop = new Map<number, ProcEntry>([[5, forked(5, 6, [ELECTRON, '--type=zygote'])], [6, forked(6, 5, [ELECTRON, '--type=zygote'])]]);
	assert.equal(mainProcessOf(5, loop), undefined);
});

test('Code OSS on the system Electron: every renderer of this VS Code, not Chrome nor another Electron app', () => {
	const { found, scan } = findVsCode([...CODE_OSS, ...CHROME_TREE, ...OTHER_APP], CODE_OSS_HOST);
	assert.deepEqual(found.filter((p) => p.renderer).map((p) => p.pid), [2073, 8548, 9693]);
	assert.ok(found.some((p) => p.pid === 1991) && found.some((p) => p.pid === 2969), 'the main process and the audio service, for the PipeWire stream');
	assert.ok(!found.some((p) => p.pid === 2153), 'a Node child of the extension host is not part of the window');
	assert.deepEqual(scan, { processes: 22, renderers: 5, matched: 3, main: 1991, exe: ELECTRON });
});

test("VS Code's own build (/usr/share/code/code) matches the same way", () => {
	const CODE = '/usr/share/code/code';
	const tree = [
		exec(700, 1, [CODE]),
		exec(701, 700, [CODE, '--type=zygote', '--no-zygote-sandbox']),
		exec(702, 700, [CODE, '--type=zygote']),
		forked(703, 702, [CODE, '--type=zygote']),
		exec(720, 700, [CODE, '--type=utility', '--utility-sub-type=node.mojom.NodeService']),
		forked(750, 703, [CODE, '--type=renderer', '--vscode-window-config=vscode:abc']),
	];
	assert.deepEqual(renderers([...tree, ...CHROME_TREE], { pid: 720, ppid: 700, uid: 1000, exes: [CODE] }), [750]);
});

test('a second VS Code window of another instance (another main process) is not ours', () => {
	const second = [exec(5000, 923, [ELECTRON, '/usr/lib/code/code.mjs', '--user-data-dir=/tmp/test']), exec(5001, 5000, [ELECTRON, '--type=zygote']), forked(5002, 5001, [ELECTRON, ...RENDERER])];
	assert.deepEqual(renderers([...CODE_OSS, ...second], CODE_OSS_HOST), [2073, 8548, 9693]);
});

test('without a readable chain the executable decides: the exe link first, else the command line', () => {
	// The main process vanished from the list: no chain reaches it, so neither renderer can be told by its parents.
	const broken = CODE_OSS.filter((e) => e.pid !== 1991);
	assert.deepEqual(renderers([...broken, ...CHROME_TREE], CODE_OSS_HOST), [2073, 8548, 9693]);
	const scan = findVsCode(broken, CODE_OSS_HOST).scan;
	assert.equal(scan.main, undefined);
	// An undumpable renderer has no exe link: its title still names the executable.
	const undumpable = broken.map((e) => (e.pid === 8548 ? { pid: e.pid, ppid: e.ppid, uid: e.uid, cmdline: e.cmdline } : e));
	assert.deepEqual(renderers(undumpable, CODE_OSS_HOST), [2073, 8548, 9693]);
	// A Chrome renderer whose chain is broken still runs another executable.
	assert.deepEqual(renderers([forked(3100, 9999, [CHROME, '--type=renderer'], CHROME)], { ...CODE_OSS_HOST, ppid: 9998 }), []);
});

test("another user's renderer is left out and not counted", () => {
	const theirs = { ...forked(6000, 1997, [ELECTRON, ...RENDERER]), uid: 1001 };
	const { found, scan } = findVsCode([...CODE_OSS, theirs], CODE_OSS_HOST);
	assert.ok(!found.some((p) => p.pid === 6000));
	assert.equal(scan.processes, 13);
});

test('scanLine says what was scanned', () => {
	const { scan } = findVsCode([...CODE_OSS, ...CHROME_TREE], CODE_OSS_HOST);
	assert.equal(scanLine(scan, 2), 'scanned 18 processes of this user: 4 with --type=renderer, 3 of this VS Code (main process 1991), 2 of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host /usr/lib/electron42/electron');
	assert.equal(scanLine({ processes: 3, renderers: 0, matched: 0, exe: ELECTRON }, 0), 'scanned 3 processes of this user: 0 with --type=renderer, 0 of this VS Code (main process not found, matched by the executable), 0 of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host /usr/lib/electron42/electron');
});
