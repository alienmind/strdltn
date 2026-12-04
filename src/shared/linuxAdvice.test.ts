import assert from 'node:assert/strict';
import test from 'node:test';
import { adviceLines, type LinuxFacts, linuxAdvice, playingQuantum } from './linuxAdvice.ts';

/** The slow Linux PC of doc/ARCHITECTURE.md: CachyOS, rt kernel, realtime and audio groups, no rtkit, power-saver. */
const SLOW_PC: LinuxFacts = {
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
	pipewire: { settings: { rate: 48000, quantum: 1024, minQuantum: 32, maxQuantum: 2048, forceQuantum: 0 }, stream: { frames: 512, rate: 48000 } },
	power: { profile: 'power-saver', source: 'powerprofilesctl' },
	enabled: true,
	latency: 'balanced',
	raised: { audio: 1, main: 1 },
};

const plain: LinuxFacts = {
	...SLOW_PC,
	distro: { name: 'Ubuntu 24.04.1 LTS', family: 'debian' },
	kernel: { release: '6.8.0-45-generic', realtime: false },
	user: { name: 'ana', groups: ['ana', 'sudo'], listedIn: ['sudo'] },
	limitGroups: [],
	limits: { rtprio: { soft: 0, hard: 0 }, nice: { soft: 0, hard: 0 } },
	rtkit: false,
	pipewire: { settings: { rate: 48000, forceQuantum: 0 }, stream: { frames: 1024, rate: 48000 } },
	power: { profile: 'balanced', source: 'powerprofilesctl' },
	raised: undefined,
};

test('the slow PC: raised to real-time, and the power profile and the buffer are proposed', () => {
	const advice = linuxAdvice(SLOW_PC);
	assert.equal(advice.state, 'raised');
	assert.equal(advice.notify, true);
	assert.deepEqual(advice.root, []);
	assert.deepEqual(advice.actions.map((a) => a.id), ['power', 'quantum', 'latency']);
	const [power, quantum] = advice.actions;
	assert.deepEqual(power && 'run' in power ? [power.run, power.undo] : [], [['powerprofilesctl', ['set', 'performance']], ['powerprofilesctl', ['set', 'power-saver']]]);
	assert.deepEqual(quantum && 'run' in quantum ? [quantum.run, quantum.undo] : [], [['pw-metadata', ['-n', 'settings', '0', 'clock.force-quantum', '1024']], ['pw-metadata', ['-n', 'settings', '0', 'clock.force-quantum', '0']]]);
	assert.match(advice.summary, /real-time priority\. It may still break up: the power profile is power-saver and PipeWire plays with a 512-frame buffer \(10\.7 ms\)\. The details say what helps\.$/);
	assert.ok(advice.findings.includes('threads: audio thread SCHED_RR 8 (chrt), main thread SCHED_RR 7 (chrt); raised so far: 1 audio and 1 main threads'));
});

test('a default Ubuntu: needs setup, the commands for Debian and rtkit, no buffer to force', () => {
	const advice = linuxAdvice(plain);
	assert.equal(advice.state, 'needs setup');
	assert.equal(advice.notify, true);
	assert.deepEqual(advice.actions.map((a) => a.id), ['power']);
	assert.equal(advice.root.length, 2);
	assert.equal(advice.root[0]?.steps[1]?.command, 'sudo gpasswd -a "$USER" audio');
	assert.equal(advice.root[1]?.steps[0]?.command, 'sudo apt install rtkit');
	assert.ok(advice.findings.includes('threads: audio thread not raised: RLIMIT_RTPRIO and RLIMIT_NICE are 0 and rtkit is not there, main thread not raised: RLIMIT_RTPRIO and RLIMIT_NICE are 0 and rtkit is not there; no song has played yet'));
});

test('rtkit there: limited, no rtkit commands, the real-time commands still offered', () => {
	const advice = linuxAdvice({ ...plain, rtkit: true, power: { profile: 'performance', source: 'powerprofilesctl' } });
	assert.equal(advice.state, 'limited');
	assert.equal(advice.notify, false);
	assert.equal(advice.root.length, 1);
	assert.deepEqual(advice.actions, []);
});

test('nice allowed, no real-time: limited, and the Fedora group when its limits file is there', () => {
	const advice = linuxAdvice({
		...plain,
		distro: { name: 'Fedora Linux 41', family: 'fedora' },
		limits: { rtprio: { soft: 0, hard: 0 }, nice: { soft: 30, hard: 30 } },
		limitGroups: [{ group: 'pipewire', file: '/etc/security/limits.d/25-pw-rlimits.conf', rtprio: 95, nice: -19 }],
	});
	assert.equal(advice.state, 'limited');
	assert.equal(advice.root[0]?.steps[0]?.command, 'sudo gpasswd -a "$USER" pipewire');
});

test('in the group, but VS Code started without the limits: no commands, the reason', () => {
	const advice = linuxAdvice({ ...SLOW_PC, limits: { rtprio: { soft: 0, hard: 0 }, nice: { soft: 0, hard: 0 } } });
	assert.equal(advice.state, 'needs setup');
	assert.equal(advice.root.length, 1, 'only rtkit');
	assert.ok(advice.helps.some((line) => line.startsWith('You are in realtime, which may use real-time priority, but VS Code did not get the limits')));
});

test('Flatpak or Snap: not possible, nothing to run as root', () => {
	const advice = linuxAdvice({ ...plain, sandbox: 'flatpak' });
	assert.equal(advice.state, 'not possible');
	assert.deepEqual(advice.root, []);
	assert.ok(advice.findings.some((line) => line.includes('VS Code in a Flatpak')));
	assert.equal(linuxAdvice({ ...plain, sandbox: 'snap' }).state, 'not possible');
});

test('no PipeWire, or a quantum forced already: no buffer proposal', () => {
	assert.ok(!linuxAdvice({ ...SLOW_PC, sound: 'pulseaudio', pipewire: undefined }).actions.some((a) => a.id === 'quantum'));
	const forced = { ...SLOW_PC, pipewire: { settings: { rate: 48000, forceQuantum: 1024 }, stream: { frames: 512, rate: 48000 } } };
	assert.deepEqual(playingQuantum(forced.pipewire), { frames: 1024, rate: 48000, forced: true });
	assert.ok(!linuxAdvice(forced).actions.some((a) => a.id === 'quantum'));
	assert.ok(!linuxAdvice({ ...SLOW_PC, latency: 'playback' }).actions.some((a) => a.id === 'latency'));
});

test('the setting off says so; the block lists findings, helps and commands', () => {
	assert.equal(linuxAdvice({ ...SLOW_PC, enabled: false }).state, 'off');
	const lines = adviceLines(linuxAdvice(plain));
	assert.equal(lines[0], 'Linux performance: needs setup');
	assert.ok(lines.includes('  what would help:'));
	assert.ok(lines.includes('    sudo gpasswd -a "$USER" audio'));
	assert.ok(lines.some((line) => line.startsWith('      # Adds you to the group audio')));
});

test('real-time allowed and no song raised yet: ready, not raised', () => {
	const advice = linuxAdvice({ ...SLOW_PC, raised: undefined });
	assert.equal(advice.state, 'ready');
	assert.ok(advice.findings.includes('threads: audio thread SCHED_RR 8 (chrt), main thread SCHED_RR 7 (chrt); no song has played yet'));
	assert.equal(adviceLines(advice)[0], 'Linux performance: ready');
});

test('a song played and no audio thread was found: not found, with the scan, and a notification', () => {
	const scan = 'scanned 412 processes of this user: 0 with --type=renderer, 0 of this VS Code (main process 1991), 0 of them with an audio thread (Semi-Realtime A or Realtime AudioW); extension host /usr/lib/electron42/electron';
	const advice = linuxAdvice({ ...SLOW_PC, raised: undefined, limitsOf: 'extension host', notFound: scan, power: { profile: 'performance', source: 'powerprofilesctl' }, pipewire: undefined });
	assert.equal(advice.state, 'not found');
	assert.equal(advice.notify, true);
	assert.equal(advice.summary, 'strdltn found no audio thread of the playing song to raise.');
	assert.ok(advice.findings.includes('threads: audio thread SCHED_RR 8 (chrt), main thread SCHED_RR 7 (chrt); a song played and no renderer with an audio thread was found'));
	assert.ok(advice.findings.includes(scan));
	assert.ok(advice.helps[0]?.startsWith('strdltn looked for the playing song\'s audio thread'));
	// No setup is offered: the account may raise, the thread was not found.
	assert.deepEqual(advice.root, []);
});
