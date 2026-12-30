// Gathers the facts of the "Linux performance" report (src/shared/linuxAdvice.ts) from the files and tools of the
// machine. Each part is optional: a file or tool that is missing leaves its fact unknown, and the report says so.
import * as os from 'node:os';
import { basename } from 'node:path';
import type { LinuxFacts } from '../shared/linuxAdvice';
import { distroFamily, groupNames, isRealtimeKernel, parseCpuInfo, parseOsRelease, parsePipewireSettings, parseProfile, parseStatus, sandboxOf, soundServer, streamQuantum } from '../shared/linuxFacts';
import { type LimitGroup, listedGroups, parseLimitsConf } from '../shared/linuxSetup';
import { ask, exists, list, readText, which } from './linuxSystem';
import { type LinuxThreads, RTKIT_SERVICE } from './linuxThreads';

/** What the host knows already: the settings and the threads raised so far. */
export interface GatherInput {
	enabled: boolean;
	latency: string;
	raised?: { audio: number; main: number };
	/** A song played and its audio thread was not raised: the report then says what the walk through `/proc` saw. */
	missed: boolean;
}

async function machine(): Promise<Pick<LinuxFacts, 'distro' | 'kernel' | 'cpu' | 'sandbox'>> {
	const os_ = parseOsRelease((await readText('/etc/os-release')) ?? (await readText('/usr/lib/os-release')) ?? '');
	const release = os.release();
	const sandbox = sandboxOf(process.env, await exists('/.flatpak-info'));
	return {
		distro: { name: os_.name, family: distroFamily(os_) },
		kernel: { release, realtime: isRealtimeKernel(release, os.version(), await readText('/sys/kernel/realtime')) },
		cpu: parseCpuInfo((await readText('/proc/cpuinfo')) ?? ''),
		...(sandbox ? { sandbox } : {}),
	};
}

async function account(): Promise<Pick<LinuxFacts, 'user' | 'limitGroups'>> {
	const name = os.userInfo().username;
	const etcGroup = (await readText('/etc/group')) ?? '';
	const groups = groupNames(parseStatus((await readText('/proc/self/status')) ?? '').groups, etcGroup);
	const limitGroups: LimitGroup[] = parseLimitsConf('/etc/security/limits.conf', (await readText('/etc/security/limits.conf')) ?? '');
	for (const file of (await list('/etc/security/limits.d')).filter((f) => f.endsWith('.conf')).sort()) {
		const path = `/etc/security/limits.d/${file}`;
		limitGroups.push(...parseLimitsConf(path, (await readText(path)) ?? ''));
	}
	return { user: { name, groups, listedIn: listedGroups(etcGroup, name) }, limitGroups };
}

/** The sound server, and PipeWire's settings and the buffer VS Code's stream asks for. */
async function sound(pids: ReadonlySet<number>): Promise<Pick<LinuxFacts, 'sound' | 'pipewire'>> {
	const runtime = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid?.() ?? 0}`;
	const metadata = await ask('pw-metadata', ['-n', 'settings']);
	const server = soundServer({
		pipewireSocket: await exists(`${runtime}/pipewire-0`),
		pwMetadata: metadata !== undefined,
		pulseSocket: await exists(`${runtime}/pulse/native`),
		pactlInfo: metadata === undefined ? await ask('pactl', ['info']) : undefined,
	});
	if (server !== 'pipewire') return { sound: server };
	const dump = await ask('pw-dump', []);
	let stream: { frames: number; rate: number } | undefined;
	try {
		stream = dump ? streamQuantum(JSON.parse(dump), pids, basename(process.execPath)) : undefined;
	} catch {
		// pw-dump printed something that is not JSON: the stream's buffer stays unknown.
	}
	return { sound: server, pipewire: { settings: parsePipewireSettings(metadata ?? ''), ...(stream ? { stream } : {}) } };
}

/** The power profile: power-profiles-daemon, else the ACPI platform profile, else the CPU governor. */
async function power(): Promise<LinuxFacts['power']> {
	const daemon = parseProfile(await ask('powerprofilesctl', ['get']));
	if (daemon) return { profile: daemon, source: 'powerprofilesctl' };
	const platform = parseProfile(await readText('/sys/firmware/acpi/platform_profile'));
	if (platform) return { profile: platform, source: 'platform_profile' };
	const governor = parseProfile(await readText('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'));
	return governor ? { profile: governor, source: 'governor' } : undefined;
}

export async function gatherLinuxFacts(threads: LinuxThreads, { missed, ...input }: GatherInput): Promise<LinuxFacts> {
	const processes = await threads.processes();
	const renderer = processes.find((p) => p.renderer)?.pid;
	const rendererLimits = renderer === undefined ? undefined : await threads.limits(renderer);
	const raiseTools = await threads.raiseTools();
	return {
		...(await machine()),
		...(await account()),
		limits: rendererLimits ?? (await threads.limits('self')),
		limitsOf: rendererLimits ? 'renderer' : 'extension host',
		tools: { chrt: raiseTools.chrt, busctl: !!(await which('busctl')), pwMetadata: !!(await which('pw-metadata')), powerprofilesctl: !!(await which('powerprofilesctl')) },
		rtkit: (await exists(RTKIT_SERVICE)) || (await exists('/usr/lib/rtkit-daemon')) || (await exists('/usr/libexec/rtkit-daemon')),
		...(await sound(new Set(processes.map((p) => p.pid)))),
		power: await power(),
		...(missed ? { notFound: await threads.scan() } : {}),
		...input,
	};
}
