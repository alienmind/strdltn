import assert from 'node:assert/strict';
import test from 'node:test';
import type { LinuxFacts } from './linuxAdvice.ts';
import { type CheckFacts, checkLines, checkRows, checkSummary, checkText, type CheckRow } from './performanceCheck.ts';
import { raiseAllCommand } from './performanceThreads.ts';

const EXE = '/usr/lib/electron42/electron';

/** The Linux PC of the maintainer, set up: CachyOS rt kernel, power profile performance, PipeWire forced to 1024. */
const LINUX: LinuxFacts = {
	distro: { name: 'CachyOS', family: 'arch' },
	kernel: { release: '6.18.0-1-cachyos-rt-bore', realtime: true },
	cpu: { model: 'Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz', threads: 8 },
	user: { name: 'jaime', groups: ['jaime', 'wheel', 'audio', 'realtime'], listedIn: ['wheel', 'audio', 'realtime'] },
	limitGroups: [{ group: 'realtime', file: '/etc/security/limits.d/99-realtime-privileges.conf', rtprio: 98, nice: -11 }],
	limits: { rtprio: { soft: 98, hard: 98 }, nice: { soft: 31, hard: 31 } },
	limitsOf: 'renderer',
	tools: { chrt: true, busctl: true, pwMetadata: true, powerprofilesctl: true },
	rtkit: false,
	sound: 'pipewire',
	pipewire: { settings: { rate: 48000, quantum: 1024, forceQuantum: 1024 }, stream: { frames: 1024, rate: 48000 } },
	power: { profile: 'performance', source: 'powerprofilesctl' },
	enabled: true,
	latency: 'interactive',
	raised: { audio: 1, main: 1 },
};

const LINUX_CHECK: CheckFacts = {
	identity: 'strdltn 0.7.0 (build v0.7.0-42-gabd3764, development)',
	at: '2026-12-04T10:00:00.000Z',
	app: 'Code - OSS',
	vscode: '1.106.0',
	electron: '37.7.0',
	chrome: '138.0.7204.251',
	platform: 'linux',
	arch: 'x64',
	os: 'CachyOS',
	kernel: { release: '6.18.0-1-cachyos-rt-bore', realtime: true },
	cpu: { model: 'Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz', threads: 8 },
	power: { profile: 'performance', source: 'powerprofilesctl' },
	threads: {
		setting: true,
		elsewhere: false,
		available: true,
		missing: '',
		played: true,
		notFound: false,
		audio: { ok: true, level: 'SCHED_RR 8', pid: 8548, tid: 8601 },
		main: { ok: true, level: 'SCHED_RR 7', pid: 8548, tid: 8548 },
	},
	linux: LINUX,
	exe: EXE,
	engine: { host: 'webview', latency: 'interactive', page: { song: 'demo.strudel', baseLatencyMs: 11, outputLatencyMs: 43, underruns: 0, playedS: 95 } },
	views: ['Faders'],
};

/** The same PC when nothing was found to raise. */
const LINUX_NOT_FOUND: CheckFacts = {
	...LINUX_CHECK,
	threads: { ...LINUX_CHECK.threads, notFound: true, audio: undefined, main: undefined },
	linux: { ...LINUX, raised: undefined, notFound: 'scanned 412 processes of this user: 0 with --type=renderer' },
	engine: { ...LINUX_CHECK.engine, page: { song: 'demo.strudel', baseLatencyMs: 11, outputLatencyMs: 43, underruns: 9, playedS: 120 } },
};

const WINDOWS: CheckFacts = {
	...LINUX_CHECK,
	app: 'Visual Studio Code',
	platform: 'win32',
	os: 'Windows 10.0.26300',
	kernel: { release: '10.0.26300' },
	cpu: { model: 'AMD Ryzen 7 5800H with Radeon Graphics', threads: 16 },
	power: { profile: 'Balanced', source: 'powercfg' },
	threads: {
		...LINUX_CHECK.threads,
		audio: { ok: true, level: 'TimeCritical', pid: 21400, tid: 22012 },
		main: { ok: true, level: 'Highest', pid: 21400, tid: 21404 },
	},
	linux: undefined,
	exe: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
	engine: { host: 'webview', latency: 'interactive', page: { song: 'demo.strudel', baseLatencyMs: 10, outputLatencyMs: 40, underruns: 2, playedS: 300 } },
	views: [],
};

/** Windows on a build with no priority helper for its platform. */
const WINDOWS_NO_HELPER: CheckFacts = {
	...WINDOWS,
	threads: { setting: true, elsewhere: false, available: false, missing: 'this build has no priority helper for win32-arm64', played: false, notFound: false },
};

const byLabel = (rows: readonly CheckRow[], label: string) => rows.find((r) => r.label === label);

// The copied text of each case, for the report and for a reader of the tests: STRDLTN_PRINT_CHECK=1 pnpm test:unit.
if (process.env.STRDLTN_PRINT_CHECK) for (const facts of [LINUX_CHECK, LINUX_NOT_FOUND, WINDOWS, WINDOWS_NO_HELPER]) console.log(`${checkText(facts, checkRows(facts), ['engine threads (process 8548): ...'])}\n`);

test('the Linux PC set up: every row ok or info, in the fixed order', () => {
	const rows = checkRows(LINUX_CHECK);
	assert.deepEqual(
		rows.map((r) => r.label),
		['strdltn', 'Editor', 'Electron', 'OS', 'Kernel', 'CPU', 'Power profile', 'Audio thread', 'Main thread', 'RLIMIT_RTPRIO', 'RLIMIT_NICE', 'Groups', 'rtkit', 'Sound server', 'Engine output buffer', 'Engine host', 'Underruns', 'Views drawing'],
	);
	assert.deepEqual(rows.filter((r) => r.state === 'fail' || r.state === 'warn'), []);
	const lines = checkLines(rows);
	assert.ok(lines.includes('[ok] Kernel:               6.18.0-1-cachyos-rt-bore, real-time'));
	assert.ok(lines.includes('[ok] Audio thread:         SCHED_RR 8, raised by strdltn (thread 8601)'));
	assert.ok(lines.includes('[ok] Main thread:          SCHED_RR 7, raised by strdltn (thread 8548)'));
	assert.ok(lines.includes('[ok] RLIMIT_RTPRIO:        98 of the renderer'));
	assert.ok(lines.includes('[ok] RLIMIT_NICE:          31 of the renderer, nice down to -11'));
	assert.ok(lines.includes('[ok] Groups:               jaime wheel audio realtime; real-time by limits file: realtime (98)'));
	assert.ok(lines.includes('[ok] Sound server:         PipeWire, buffer 1024 frames (21.3 ms), forced'));
	assert.ok(lines.includes('[ok] Underruns:            0 in 1:35 of sound (0.0 a minute)'));
	assert.equal(checkSummary(rows), 'strdltn performance check: nothing failed.');
});

test('not found on Linux: the root one-liner with this VS Code\'s executable, and many underruns fail', () => {
	const rows = checkRows(LINUX_NOT_FOUND);
	const audio = byLabel(rows, 'Audio thread');
	assert.equal(audio?.state, 'fail');
	assert.equal(audio?.value, 'not found');
	assert.deepEqual(audio?.explain, [
		'Why: strdltn did not find the playing song\'s audio thread among VS Code\'s renderers, so it raised nothing.',
		'Fix now (as root), raises every audio thread of this VS Code and its main thread:',
		`  ${raiseAllCommand(EXE)}`,
		'Then keep the song playing and run "strdltn: Diagnostics": its "engine threads" block lists the threads strdltn sees; paste it into an issue.',
	]);
	assert.equal(byLabel(rows, 'Main thread')?.state, 'fail');
	assert.equal(byLabel(rows, 'Underruns')?.state, 'fail');
	assert.equal(byLabel(rows, 'Underruns')?.value, '9 in 2:00 of sound (4.5 a minute)');
	assert.equal(checkSummary(rows), 'strdltn performance check: 3 failed.');
});

test('the one-liner keeps the maintainer\'s form and falls back to *electron* for an odd path', () => {
	assert.equal(
		raiseAllCommand('/usr/share/code/code'),
		'sudo sh -c \'for f in /proc/[0-9]*/task/*/comm; do case "$(cat "$f" 2>/dev/null)" in "Semi-Realtime A"|"Realtime AudioW") p=${f#/proc/}; p=${p%%/*}; t=${f%/comm}; t=${t##*/}; case "$(readlink /proc/$p/exe)" in /usr/share/code/code) chrt -r -p 8 "$t" && chrt -r -p 7 "$p" && echo "raised renderer $p: audio thread $t RR 8, main thread $p RR 7";; esac;; esac; done\'',
	);
	assert.match(raiseAllCommand('/opt/My Code/code'), /in \*electron\*\) chrt/);
});

test('a refused main thread on Arch: chrt with its pid now, the realtime-privileges steps for good', () => {
	const facts: CheckFacts = {
		...LINUX_CHECK,
		threads: { ...LINUX_CHECK.threads, main: { ok: false, level: 'nice 0', pid: 8548, tid: 8548, error: 'chrt: failed to set pid 8548\'s policy: Operation not permitted' } },
		linux: { ...LINUX, user: { name: 'ana', groups: ['ana'], listedIn: [] }, limitGroups: [], limits: { rtprio: { soft: 0, hard: 0 }, nice: { soft: 0, hard: 0 } } },
	};
	const main = byLabel(checkRows(facts), 'Main thread');
	assert.equal(main?.state, 'fail');
	assert.deepEqual(main?.explain, [
		'Why: your account may not raise it: RLIMIT_RTPRIO and RLIMIT_NICE are 0 and rtkit is not there.',
		'Fix now, until VS Code restarts (as root):',
		'  sudo chrt -r -p 7 8548',
		'Fix for good (Arch; log out and in after):',
		'  sudo pacman -S --needed realtime-privileges   # undo: sudo pacman -Rns realtime-privileges',
		'  sudo gpasswd -a "$USER" realtime   # undo: sudo gpasswd -d "$USER" realtime',
	]);
	assert.equal(byLabel(checkRows(facts), 'RLIMIT_RTPRIO')?.state, 'fail');
	assert.equal(byLabel(checkRows(facts), 'Groups')?.state, 'fail');
});

test('Windows with the helper: both threads raised, the power plan, no Linux rows', () => {
	const rows = checkRows(WINDOWS);
	const lines = checkLines(rows);
	assert.ok(lines.includes('[ok] Audio thread:         TimeCritical, raised by strdltn (thread 22012)'));
	assert.ok(lines.includes('[ok] Main thread:          Highest, raised by strdltn (thread 21404)'));
	assert.ok(lines.includes('[ok] Power profile:        Balanced (powercfg)'));
	assert.ok(lines.includes('[--] Limits:               Linux only (on win32 strdltn needs no limits)'));
	assert.ok(lines.includes('[--] Sound server:         Windows audio in shared mode, not read'));
	assert.ok(lines.includes('[wr] Underruns:            2 in 5:00 of sound (0.4 a minute)'));
	assert.equal(byLabel(rows, 'Kernel')?.state, 'info');
});

test('Windows without the helper: both threads fail with the way out, no sudo', () => {
	const rows = checkRows(WINDOWS_NO_HELPER);
	const audio = byLabel(rows, 'Audio thread');
	assert.equal(audio?.state, 'fail');
	assert.equal(audio?.value, 'not possible: this build has no priority helper for win32-arm64');
	assert.ok(!(audio?.explain ?? []).some((line) => line.includes('sudo')));
	assert.equal(byLabel(rows, 'Main thread')?.state, 'fail');
});

test('a power-saver profile warns with the command and its undo', () => {
	const rows = checkRows({ ...LINUX_CHECK, power: { profile: 'power-saver', source: 'powerprofilesctl' } });
	const power = byLabel(rows, 'Power profile');
	assert.equal(power?.state, 'warn');
	assert.ok(power?.explain?.includes('  powerprofilesctl set performance   # undo: powerprofilesctl set power-saver'));
	const windows = byLabel(checkRows({ ...WINDOWS, power: { profile: 'Power saver', source: 'powercfg' } }), 'Power profile');
	assert.ok(windows?.explain?.includes('  powercfg /setactive SCHEME_BALANCED   # undo: powercfg /setactive SCHEME_MAX'));
});

test('a small PipeWire buffer warns; skips before a song plays and with the setting off', () => {
	const small = checkRows({ ...LINUX_CHECK, linux: { ...LINUX, pipewire: { settings: { rate: 48000, forceQuantum: 0 }, stream: { frames: 256, rate: 48000 } } } });
	assert.equal(byLabel(small, 'Sound server')?.state, 'warn');
	assert.ok(byLabel(small, 'Sound server')?.explain?.includes('  pw-metadata -n settings 0 clock.force-quantum 1024   # undo: pw-metadata -n settings 0 clock.force-quantum 0'));
	const before = checkRows({ ...LINUX_CHECK, threads: { ...LINUX_CHECK.threads, played: false, audio: undefined, main: undefined }, engine: { host: 'webview', latency: 'interactive' } });
	assert.equal(byLabel(before, 'Audio thread')?.value, 'no song has played yet; would be SCHED_RR 8 (chrt)');
	assert.equal(byLabel(before, 'Underruns')?.state, 'skip');
	const off = checkRows({ ...WINDOWS, threads: { ...WINDOWS.threads, setting: false } });
	assert.equal(byLabel(off, 'Audio thread')?.state, 'skip');
});

test('the copied text starts with the build and the time and ends with the extra block', () => {
	const text = checkText(WINDOWS, checkRows(WINDOWS), ['engine threads (process 21400):']).split('\n');
	assert.deepEqual(text.slice(0, 4), ['strdltn performance check', WINDOWS.identity, WINDOWS.at, '']);
	assert.equal(text.at(-1), 'engine threads (process 21400):');
	assert.ok(text.every((line) => /^[\x20-\x7e]*$/.test(line)), 'plain ASCII');
});

test('the engine page: its real-time audio thread, its main thread as read, its underruns and latency', () => {
	const pageThread = { name: 'Realtime AudioWorklet thread', level: 'TimeCritical', main: { name: 'CrRendererMain', level: 'Normal' } };
	const page: CheckFacts = {
		...WINDOWS,
		threads: { ...WINDOWS.threads, elsewhere: true, audio: undefined, main: undefined },
		engine: { host: 'browser', latency: 'interactive', page: { song: 'demo.strudel', baseLatencyMs: 10, outputLatencyMs: 40, underruns: 0, playedS: 120 }, pageThread },
	};
	const rows = checkRows(page);
	assert.equal(byLabel(rows, 'Audio thread')?.state, 'ok');
	assert.match(byLabel(rows, 'Audio thread')?.value ?? '', /Realtime AudioWorklet thread, TimeCritical, in the engine page, real-time by Chromium/);
	assert.equal(byLabel(rows, 'Main thread')?.state, 'info');
	assert.match(byLabel(rows, 'Main thread')?.value ?? '', /^Normal, in the engine page/);
	const idle = checkRows({ ...page, engine: { ...page.engine, pageThread: { ...pageThread, main: { name: 'code', level: 'SCHED_IDLE nice 0' } } } });
	assert.equal(byLabel(idle, 'Main thread')?.state, 'warn');
	assert.match(byLabel(idle, 'Main thread')?.value ?? '', /^SCHED_IDLE nice 0, in the engine page/);
	assert.match(byLabel(checkRows({ ...page, engine: { ...page.engine, pageThread: { name: pageThread.name } } }), 'Main thread')?.value ?? '', /^level not read/);
	assert.equal(byLabel(rows, 'Underruns')?.state, 'ok');
	assert.match(byLabel(rows, 'Engine output buffer')?.value ?? '', /output latency 40 ms \(demo.strudel, in the engine page\)/);
	const frame = checkRows({ ...page, engine: { ...page.engine, pageThread: { name: 'Semi-Realtime AudioWorklet thread' } } });
	assert.equal(byLabel(frame, 'Audio thread')?.state, 'warn');
	assert.equal(byLabel(checkRows({ ...page, engine: { host: 'browser', latency: 'interactive' } }), 'Audio thread')?.state, 'skip');
});
