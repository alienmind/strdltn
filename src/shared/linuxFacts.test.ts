import assert from 'node:assert/strict';
import test from 'node:test';
import { distroFamily, groupNames, isRealtimeKernel, niceFloor, parseCpuInfo, parseLimits, parseOsRelease, parsePipewireSettings, parseProfile, parseStat, parseStatus, sandboxOf, schedLabel, soundServer, streamQuantum } from './linuxFacts.ts';

const CACHYOS = 'NAME="CachyOS Linux"\nPRETTY_NAME="CachyOS"\nID=cachyos\nID_LIKE=arch\nBUILD_ID=rolling\n';
const UBUNTU = 'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nID=ubuntu\nID_LIKE=debian\n';
const FEDORA = 'NAME="Fedora Linux"\nVERSION="41 (Workstation Edition)"\nID=fedora\nPRETTY_NAME="Fedora Linux 41 (Workstation Edition)"\n';
const MINT = 'NAME="Linux Mint"\nID=linuxmint\nID_LIKE="ubuntu debian"\nPRETTY_NAME="Linux Mint 22"\n';
const SUSE = 'NAME="openSUSE Tumbleweed"\nID="opensuse-tumbleweed"\nID_LIKE="opensuse suse"\n';

test('os-release names the distribution and its family', () => {
	assert.deepEqual(parseOsRelease(CACHYOS), { id: 'cachyos', idLike: ['arch'], name: 'CachyOS' });
	assert.equal(distroFamily(parseOsRelease(CACHYOS)), 'arch');
	assert.equal(distroFamily(parseOsRelease(UBUNTU)), 'debian');
	assert.equal(distroFamily(parseOsRelease(MINT)), 'debian');
	assert.equal(distroFamily(parseOsRelease(FEDORA)), 'fedora');
	assert.equal(distroFamily(parseOsRelease(SUSE)), 'other');
	assert.equal(parseOsRelease('').name, 'Linux');
});

test('a real-time kernel is found by its file, its version or its release', () => {
	assert.equal(isRealtimeKernel('6.12.1-2-cachyos-rt-bore', '#1 SMP PREEMPT_DYNAMIC', undefined), true);
	assert.equal(isRealtimeKernel('6.8.0-1009-realtime', '', undefined), true);
	assert.equal(isRealtimeKernel('6.8.0-45-generic', '#45 SMP PREEMPT_RT Thu', undefined), true);
	assert.equal(isRealtimeKernel('6.8.0-45-generic', '#45 SMP PREEMPT_DYNAMIC', '1\n'), true);
	assert.equal(isRealtimeKernel('6.8.0-45-generic', '#45 SMP PREEMPT_DYNAMIC', undefined), false);
	assert.equal(isRealtimeKernel('6.11.5-arch1-1', '#1 SMP PREEMPT_DYNAMIC', '0'), false);
});

const LIMITS = [
	'Limit                     Soft Limit           Hard Limit           Units     ',
	'Max cpu time              unlimited            unlimited            seconds   ',
	'Max nice priority         31                   31                   ',
	'Max realtime priority     98                   98                   ',
	'Max realtime timeout      unlimited            unlimited            us        ',
].join('\n');

test('limits: real-time priority and nice, and the lowest nice they allow', () => {
	const limits = parseLimits(LIMITS);
	assert.deepEqual(limits, { rtprio: { soft: 98, hard: 98 }, nice: { soft: 31, hard: 31 } });
	assert.equal(niceFloor(limits), -11);
	const none = parseLimits('Max nice priority         0                    0\nMax realtime priority     0                    0\n');
	assert.equal(niceFloor(none), 20);
	assert.equal(niceFloor(parseLimits('Max nice priority unlimited unlimited')), -20);
	assert.deepEqual(parseLimits('').rtprio, { soft: 0, hard: 0 });
});

test('stat: policy, real-time priority and nice, with a name that has spaces and parentheses', () => {
	const fields = (nice: number, prio: number, policy: number) => {
		const after = Array.from({ length: 50 }, (_, i) => String(i + 3));
		after[19 - 3] = String(nice);
		after[40 - 3] = String(prio);
		after[41 - 3] = String(policy);
		after[0] = 'S';
		return after.join(' ');
	};
	assert.deepEqual(parseStat(`4242 (Semi-Realtime A) ${fields(0, 0, 0)}`), { nice: 0, rtPriority: 0, policy: 'other' });
	assert.deepEqual(parseStat(`4242 (a (b) c) ${fields(-10, 0, 0)}`), { nice: -10, rtPriority: 0, policy: 'other' });
	assert.deepEqual(parseStat(`4242 (code) ${fields(0, 8, 2)}`), { nice: 0, rtPriority: 8, policy: 'rr' });
	assert.equal(parseStat('garbage'), undefined);
	assert.equal(schedLabel({ nice: 0, rtPriority: 8, policy: 'rr' }), 'SCHED_RR 8');
	assert.equal(schedLabel({ nice: 5, rtPriority: 0, policy: 'other' }), 'nice 5');
	assert.equal(schedLabel({ nice: 0, rtPriority: 0, policy: 'batch' }), 'SCHED_BATCH nice 0');
	assert.equal(schedLabel(undefined), 'not readable');
});

test('status and /etc/group give the group names', () => {
	const status = parseStatus('Name:\tcode\nUid:\t1000\t1000\t1000\t1000\nGid:\t1000\t1000\t1000\t1000\nGroups:\t967 995 998 1000 \n');
	assert.deepEqual(status, { uid: 1000, groups: [967, 995, 998, 1000] });
	const etc = 'root:x:0:root\nrealtime:x:967:jaime\naudio:x:995:jaime\nwheel:x:998:jaime\njaime:x:1000:\n';
	assert.deepEqual(groupNames(status.groups, etc), ['realtime', 'audio', 'wheel', 'jaime']);
	assert.deepEqual(parseStatus('Name: x\n'), { groups: [] });
	assert.deepEqual(parseStatus('Name:\telectron\nState:\tS (sleeping)\nTgid:\t8548\nPid:\t8548\nPPid:\t1997\nUid:\t1000\t1000\t1000\t1000\n'), { uid: 1000, ppid: 1997, groups: [] });
});

test('cpuinfo gives the model and the logical processors', () => {
	const text = ['processor\t: 0', 'model name\t: Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz', '', 'processor\t: 1', 'model name\t: Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz'].join('\n');
	assert.deepEqual(parseCpuInfo(text), { model: 'Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz', threads: 2 });
	assert.deepEqual(parseCpuInfo(''), { model: 'unknown', threads: 0 });
});

test('PipeWire settings and the stream VS Code plays', () => {
	const settings = [
		'Found "settings" metadata 31',
		"update: id:0 key:'log.level' value:'2' type:''",
		"update: id:0 key:'clock.rate' value:'48000' type:''",
		"update: id:0 key:'clock.quantum' value:'1024' type:''",
		"update: id:0 key:'clock.min-quantum' value:'32' type:''",
		"update: id:0 key:'clock.max-quantum' value:'2048' type:''",
		"update: id:0 key:'clock.force-quantum' value:'0' type:''",
	].join('\n');
	assert.deepEqual(parsePipewireSettings(settings), { rate: 48000, quantum: 1024, minQuantum: 32, maxQuantum: 2048, forceQuantum: 0 });
	const node = (props: Record<string, unknown>) => ({ type: 'PipeWire:Interface:Node', info: { props } });
	const dump = [
		{ type: 'PipeWire:Interface:Core' },
		node({ 'application.process.id': 900, 'application.process.binary': 'firefox', 'node.latency': '256/48000' }),
		node({ 'application.process.id': 1234, 'application.process.binary': 'electron', 'node.latency': '512/48000' }),
		node({ 'application.process.binary': 'electron', 'node.latency': '1024/48000' }),
	];
	assert.deepEqual(streamQuantum(dump, new Set([1234]), 'code-oss'), { frames: 512, rate: 48000 });
	assert.deepEqual(streamQuantum(dump, new Set(), 'electron'), { frames: 512, rate: 48000 });
	assert.equal(streamQuantum(dump, new Set([5]), 'code'), undefined);
	assert.equal(streamQuantum('not json', new Set([5]), 'code'), undefined);
});

test('a profile is the first line, trimmed', () => {
	assert.equal(parseProfile('power-saver\n'), 'power-saver');
	assert.equal(parseProfile(''), undefined);
	assert.equal(parseProfile(undefined), undefined);
});

test('the sound server, and the sandbox VS Code runs in', () => {
	const none = { pipewireSocket: false, pwMetadata: false, pulseSocket: false };
	assert.equal(soundServer({ ...none, pipewireSocket: true }), 'pipewire');
	assert.equal(soundServer({ ...none, pulseSocket: true, pactlInfo: 'Server Name: PulseAudio (on PipeWire 1.6.0)' }), 'pipewire');
	assert.equal(soundServer({ ...none, pulseSocket: true }), 'pulseaudio');
	assert.equal(soundServer(none), 'alsa');
	assert.equal(sandboxOf({}, true), 'flatpak');
	assert.equal(sandboxOf({ SNAP: '/snap/code/180' }, false), 'snap');
	assert.equal(sandboxOf({}, false), undefined);
});
