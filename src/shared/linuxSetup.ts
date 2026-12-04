// The commands that give a Linux account the limits to raise a song's threads, for the user to run in a terminal with
// sudo: strdltn never runs them. Plain POSIX sh, one line each, with what it does and how to undo it. Written for the
// families of src/shared/linuxFacts.ts; a group that a limits file already gives real-time is used as it is.
//
// The package and group names (read, not run here): Arch's `realtime-privileges` makes the group `realtime` with
// rtprio 98; Debian's `jackd2` offers `@audio - rtprio 95` in /etc/security/limits.d/audio.conf; Fedora's PipeWire
// ships /etc/security/limits.d/25-pw-rlimits.conf for `@pipewire` (rtprio 95, nice -19).
//
// To change the behavior, add a case to linuxSetup.test.ts first.
import type { DistroFamily } from './linuxFacts.ts';

/** A group that a file of /etc/security/limits.d gives a real-time priority or a nice value. */
export interface LimitGroup {
	group: string;
	file: string;
	rtprio: number;
	/** The lowest nice, 0 when the file gives none. */
	nice: number;
}

export interface RootStep {
	command: string;
	what: string;
	undo: string;
}

export interface RootSection {
	title: string;
	steps: RootStep[];
}

/** The real-time priority a thread of ours needs (Chromium's SCHED_RR 8). */
const NEEDED_RTPRIO = 8;

/** The `@group` lines of one limits file: `@audio - rtprio 95`, `@pipewire soft nice -19`. */
export function parseLimitsConf(file: string, text: string): LimitGroup[] {
	const groups = new Map<string, LimitGroup>();
	for (const line of text.split(/\r?\n/)) {
		const [domain, type, item, value] = line.replace(/#.*/, '').trim().split(/\s+/);
		if (!domain?.startsWith('@') || !type || !item || value === undefined || type === 'soft') continue;
		const number = Number(value);
		if (!Number.isFinite(number)) continue;
		const group = groups.get(domain.slice(1)) ?? { group: domain.slice(1), file, rtprio: 0, nice: 0 };
		if (item === 'rtprio') group.rtprio = Math.max(group.rtprio, number);
		else if (item === 'nice') group.nice = Math.min(group.nice, number);
		else continue;
		groups.set(group.group, group);
	}
	return [...groups.values()];
}

/** The groups whose `/etc/group` line lists `user` as a member: what the next login gets. */
export function listedGroups(etcGroup: string, user: string): string[] {
	return etcGroup
		.split(/\r?\n/)
		.map((line) => line.split(':'))
		.filter(([, , , members]) => (members ?? '').split(',').includes(user))
		.map(([name]) => name ?? '')
		.filter(Boolean);
}

const limitsFile = (group: string) => `/etc/security/limits.d/95-strdltn-${group}.conf`;

function writeLimits(group: string): RootStep {
	const file = limitsFile(group);
	return {
		command: `printf '@${group} - rtprio 95\\n@${group} - nice -10\\n' | sudo tee ${file}`,
		what: `Writes ${file}: members of the group ${group} may use real-time priority up to 95 and nice down to -10.`,
		undo: `sudo rm ${file}`,
	};
}

function join(group: string, why: string): RootStep {
	return { command: `sudo gpasswd -a "$USER" ${group}`, what: `Adds you to the group ${group}${why}.`, undo: `sudo gpasswd -d "$USER" ${group}` };
}

/** The steps that give the account real-time priority, by family, or by a group a limits file already has. */
function realtimeSteps(family: DistroFamily, groups: readonly LimitGroup[]): RootStep[] {
	const existing = groups.find((g) => g.rtprio >= NEEDED_RTPRIO);
	if (existing) return [join(existing.group, `, which ${existing.file} lets use real-time priority up to ${existing.rtprio}`)];
	if (family === 'arch') {
		return [
			{ command: 'sudo pacman -S --needed realtime-privileges', what: 'Installs realtime-privileges: the group realtime and a limits file that lets it use real-time priority.', undo: 'sudo pacman -Rns realtime-privileges' },
			join('realtime', ''),
		];
	}
	if (family === 'debian') return [writeLimits('audio'), join('audio', ' (it also lets you open the sound devices directly)')];
	return [{ command: 'sudo groupadd -f realtime', what: 'Makes the group realtime, if it is not there.', undo: 'sudo groupdel realtime' }, writeLimits('realtime'), join('realtime', '')];
}

const RTKIT: Record<DistroFamily, RootStep> = {
	arch: { command: 'sudo pacman -S --needed rtkit', what: 'Installs rtkit, which lets a desktop program lower the nice value of its threads.', undo: 'sudo pacman -Rns rtkit' },
	debian: { command: 'sudo apt install rtkit', what: 'Installs rtkit, which lets a desktop program lower the nice value of its threads.', undo: 'sudo apt remove rtkit' },
	fedora: { command: 'sudo dnf install rtkit', what: 'Installs rtkit, which lets a desktop program lower the nice value of its threads.', undo: 'sudo dnf remove rtkit' },
	other: { command: '# install the package rtkit with your package manager', what: 'rtkit lets a desktop program lower the nice value of its threads.', undo: 'remove the package rtkit' },
};

/**
 * The sections for the details: real-time for the account, and rtkit as the smaller way (`offerRtkit`). None for
 * real-time when the account is in such a group already, or listed in one for its next login: then the help says why
 * the limits did not arrive.
 */
export function rootSections(family: DistroFamily, groups: readonly LimitGroup[], user: { groups: string[]; listedIn: string[] }, offerRtkit: boolean): RootSection[] {
	const granted = groups.some((g) => g.rtprio >= NEEDED_RTPRIO && (user.listedIn.includes(g.group) || user.groups.includes(g.group)));
	const sections: RootSection[] = [];
	if (!granted) sections.push({ title: 'Real-time priority for your account, then log out and in again', steps: realtimeSteps(family, groups) });
	if (offerRtkit) sections.push({ title: 'Or, a smaller gain without real-time: rtkit', steps: [RTKIT[family]] });
	return sections;
}

/** The text of "Copy commands": each step as a comment and its line, so the whole text can be pasted into sh. */
export function copyText(sections: readonly RootSection[]): string {
	const lines: string[] = [];
	for (const section of sections) {
		lines.push(`# strdltn: ${section.title}`);
		for (const step of section.steps) lines.push(`# ${step.what} Undo: ${step.undo}`, step.command);
		lines.push('');
	}
	return lines.join('\n');
}
