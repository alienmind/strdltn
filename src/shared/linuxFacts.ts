// What the Linux performance helper reads about the machine (src/extension/linuxSystem.ts), as pure parsers over the
// text of `/proc`, `/sys`, `/etc` files and the output of a few standard tools, so every one is tested on Windows.
// What the helper decides from these facts is src/shared/linuxAdvice.ts.
//
// To change the behavior, add a case to linuxFacts.test.ts first.

/** `/etc/os-release`, the fields used. */
export interface OsRelease {
	id: string;
	idLike: string[];
	name: string;
}

/** The families the root commands are written for; `other` gets the generic text. */
export type DistroFamily = 'arch' | 'debian' | 'fedora' | 'other';

/** A resource limit as `/proc/<pid>/limits` lists it. `Infinity` is `unlimited`. */
export interface Limit {
	soft: number;
	hard: number;
}

/** The limits the kernel checks when another process raises a thread of this one. */
export interface ThreadLimits {
	rtprio: Limit;
	nice: Limit;
}

/** A thread's scheduling, from `/proc/<pid>/task/<tid>/stat`. */
export interface ThreadSched {
	policy: SchedPolicy;
	/** The real-time priority, 0 for the normal policies. */
	rtPriority: number;
	nice: number;
}

export type SchedPolicy = 'other' | 'fifo' | 'rr' | 'batch' | 'idle' | 'deadline' | 'unknown';

/** PipeWire's `settings` metadata (`pw-metadata -n settings`), the clock part. 0 or missing means not set. */
export interface PipewireSettings {
	rate?: number;
	quantum?: number;
	minQuantum?: number;
	maxQuantum?: number;
	forceQuantum?: number;
}

/** Splits `KEY=value` lines, with or without quotes, as os-release(5) writes them. */
function keyValues(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
		if (!match?.[1]) continue;
		map.set(match[1], (match[2] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2'));
	}
	return map;
}

export function parseOsRelease(text: string): OsRelease {
	const fields = keyValues(text);
	return {
		id: (fields.get('ID') ?? 'linux').toLowerCase(),
		idLike: (fields.get('ID_LIKE') ?? '').toLowerCase().split(/\s+/).filter(Boolean),
		name: fields.get('PRETTY_NAME') ?? fields.get('NAME') ?? 'Linux',
	};
}

const FAMILIES: Record<Exclude<DistroFamily, 'other'>, readonly string[]> = {
	arch: ['arch'],
	debian: ['debian', 'ubuntu'],
	fedora: ['fedora', 'rhel', 'centos'],
};

/** The family by ID first, then by ID_LIKE: CachyOS and Manjaro are `arch`, Mint and Pop!_OS `debian`. */
export function distroFamily(os: OsRelease): DistroFamily {
	for (const id of [os.id, ...os.idLike]) {
		for (const [family, ids] of Object.entries(FAMILIES)) if (ids.includes(id)) return family as DistroFamily;
	}
	return 'other';
}

/**
 * A real-time kernel: `/sys/kernel/realtime` is 1 with PREEMPT_RT, `os.version()` names PREEMPT_RT, or the release has
 * an `rt` part (`6.12.1-2-cachyos-rt-bore`, `6.8.0-1009-realtime`).
 */
export function isRealtimeKernel(release: string, version: string, realtimeFile: string | undefined): boolean {
	if (realtimeFile?.trim() === '1') return true;
	if (/PREEMPT_RT/.test(version)) return true;
	return release.toLowerCase().split(/[-.+_]/).some((part) => part === 'rt' || part === 'realtime');
}

function limitValue(text: string | undefined): number {
	if (text === undefined || text === 'unlimited') return Number.POSITIVE_INFINITY;
	const value = Number(text);
	return Number.isFinite(value) ? value : 0;
}

/** `/proc/<pid>/limits`: the rows "Max realtime priority" and "Max nice priority". A missing row is 0, the default. */
export function parseLimits(text: string): ThreadLimits {
	const row = (name: string): Limit => {
		const line = text.split(/\r?\n/).find((l) => l.startsWith(name));
		if (!line) return { soft: 0, hard: 0 };
		const [soft, hard] = line.slice(name.length).trim().split(/\s+/);
		return { soft: limitValue(soft), hard: limitValue(hard) };
	};
	return { rtprio: row('Max realtime priority'), nice: row('Max nice priority') };
}

/** The lowest nice the kernel lets a thread with this RLIMIT_NICE be given without CAP_SYS_NICE: 20 - limit, at least -20. */
export function niceFloor(limits: ThreadLimits): number {
	return Math.max(-20, 20 - Math.min(40, limits.nice.soft));
}

const POLICIES: Record<number, SchedPolicy> = { 0: 'other', 1: 'fifo', 2: 'rr', 3: 'batch', 5: 'idle', 6: 'deadline' };

/**
 * `/proc/<pid>/task/<tid>/stat`. The name in parentheses may hold spaces and parentheses, so the fields are counted
 * after the last `)`: field 19 is nice, 40 rt_priority, 41 policy (proc_pid_stat(5)).
 */
export function parseStat(text: string): ThreadSched | undefined {
	const end = text.lastIndexOf(')');
	if (end < 0) return undefined;
	const fields = text.slice(end + 1).trim().split(/\s+/);
	const field = (n: number) => Number(fields[n - 3]);
	const nice = field(19);
	const rtPriority = field(40);
	const policy = field(41);
	if (!Number.isFinite(nice) || !Number.isFinite(policy)) return undefined;
	return { nice, rtPriority: Number.isFinite(rtPriority) ? rtPriority : 0, policy: POLICIES[policy] ?? 'unknown' };
}

/** A thread's scheduling for a person: `SCHED_RR 8`, `nice -10`. */
export function schedLabel(sched: ThreadSched | undefined): string {
	if (!sched) return 'not readable';
	if (sched.policy === 'rr' || sched.policy === 'fifo') return `SCHED_${sched.policy.toUpperCase()} ${sched.rtPriority}`;
	return `${sched.policy === 'other' ? '' : `SCHED_${sched.policy.toUpperCase()} `}nice ${sched.nice}`;
}

/** `/proc/<pid>/status`: the real uid, the parent (as the pid namespace of this `/proc` sees it) and the supplementary groups. */
export function parseStatus(text: string): { uid?: number; ppid?: number; groups: number[] } {
	const field = (name: string) => text.split(/\r?\n/).find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1).trim();
	const number = (value: string | undefined) => (value ? Number(value) : Number.NaN);
	const uid = number(field('Uid')?.split(/\s+/)[0]);
	const ppid = number(field('PPid'));
	const groups = (field('Groups') ?? '').split(/\s+/).filter(Boolean).map(Number).filter(Number.isFinite);
	return { ...(Number.isFinite(uid) ? { uid } : {}), ...(Number.isFinite(ppid) ? { ppid } : {}), groups };
}

/** The names of `gids` from `/etc/group`; a gid not listed there is left out. */
export function groupNames(gids: readonly number[], etcGroup: string): string[] {
	const names = new Map<number, string>();
	for (const line of etcGroup.split(/\r?\n/)) {
		const [name, , gid] = line.split(':');
		if (name && gid !== undefined && gid !== '') names.set(Number(gid), name);
	}
	return gids.map((gid) => names.get(gid)).filter((name): name is string => !!name);
}

/** `/proc/cpuinfo`: the model of the first processor and the number of logical processors. */
export function parseCpuInfo(text: string): { model: string; threads: number } {
	const lines = text.split(/\r?\n/);
	const model = lines.find((line) => /^model name\s*:/.test(line))?.replace(/^model name\s*:\s*/, '').trim();
	return { model: model || 'unknown', threads: lines.filter((line) => /^processor\s*:/.test(line)).length };
}

/** `pw-metadata -n settings`: lines like `update: id:0 key:'clock.force-quantum' value:'1024' type:''`. */
export function parsePipewireSettings(text: string): PipewireSettings {
	const keys: Record<string, keyof PipewireSettings> = {
		'clock.rate': 'rate',
		'clock.quantum': 'quantum',
		'clock.min-quantum': 'minQuantum',
		'clock.max-quantum': 'maxQuantum',
		'clock.force-quantum': 'forceQuantum',
	};
	const settings: PipewireSettings = {};
	for (const match of text.matchAll(/key:'([^']+)'\s+value:'([^']*)'/g)) {
		const key = keys[match[1] ?? ''];
		const value = Number(match[2]);
		if (key && Number.isFinite(value)) settings[key] = value;
	}
	return settings;
}

/** A PipeWire node, the fields of `pw-dump` used. */
interface DumpNode {
	pid?: number;
	binary?: string;
	latency?: string;
}

function dumpNodes(dump: unknown): DumpNode[] {
	if (!Array.isArray(dump)) return [];
	const nodes: DumpNode[] = [];
	for (const item of dump) {
		if (typeof item !== 'object' || item === null) continue;
		const { type, info } = item as { type?: unknown; info?: unknown };
		if (type !== 'PipeWire:Interface:Node' || typeof info !== 'object' || info === null) continue;
		const props = (info as { props?: unknown }).props;
		if (typeof props !== 'object' || props === null) continue;
		const p = props as Record<string, unknown>;
		nodes.push({
			pid: Number(p['application.process.id']) || undefined,
			binary: typeof p['application.process.binary'] === 'string' ? p['application.process.binary'] : undefined,
			latency: typeof p['node.latency'] === 'string' ? p['node.latency'] : undefined,
		});
	}
	return nodes;
}

/**
 * The buffer a VS Code stream asks PipeWire for (`node.latency` = `512/48000` in `pw-dump`), in frames: the stream of
 * one of `pids`, else of a process whose binary is `binary`. Chromium opens the output in its audio service (a utility
 * process or the browser process), so `pids` are all of VS Code's processes, not the renderers. The smallest one, as
 * PipeWire runs the graph at the smallest buffer asked for. Undefined when no such stream plays.
 */
export function streamQuantum(dump: unknown, pids: ReadonlySet<number>, binary: string): { frames: number; rate: number } | undefined {
	const nodes = dumpNodes(dump).filter((node) => node.latency && ((node.pid && pids.has(node.pid)) || node.binary === binary));
	const sizes = nodes.map((node) => /^(\d+)\/(\d+)$/.exec(node.latency ?? '')).filter((m): m is RegExpExecArray => !!m);
	if (!sizes.length) return undefined;
	const smallest = sizes.map((m) => ({ frames: Number(m[1]), rate: Number(m[2]) })).sort((a, b) => a.frames / a.rate - b.frames / b.rate)[0];
	return smallest;
}

/** The power profile as `powerprofilesctl get` prints it, or `/sys/firmware/acpi/platform_profile`, trimmed. */
export function parseProfile(text: string | undefined): string | undefined {
	const value = text?.trim().split(/\r?\n/)[0]?.trim();
	return value || undefined;
}

/**
 * The sound server: PipeWire when its socket is there or `pw-metadata` answered (also behind its PulseAudio layer,
 * which `pactl info` names "PulseAudio (on PipeWire ...)"), else PulseAudio, else plain ALSA.
 */
export function soundServer(probe: { pipewireSocket: boolean; pwMetadata: boolean; pulseSocket: boolean; pactlInfo?: string }): 'pipewire' | 'pulseaudio' | 'alsa' {
	if (probe.pipewireSocket || probe.pwMetadata || /on PipeWire/i.test(probe.pactlInfo ?? '')) return 'pipewire';
	return probe.pulseSocket || /Server Name:\s*pulseaudio/i.test(probe.pactlInfo ?? '') ? 'pulseaudio' : 'alsa';
}

/** VS Code in a Flatpak (`/.flatpak-info`, `FLATPAK_ID`) or a Snap (`SNAP`). */
export function sandboxOf(env: Record<string, string | undefined>, flatpakInfo: boolean): 'flatpak' | 'snap' | undefined {
	if (flatpakInfo || env.FLATPAK_ID) return 'flatpak';
	return env.SNAP ? 'snap' : undefined;
}
