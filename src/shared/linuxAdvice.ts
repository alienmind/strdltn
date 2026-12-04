// The "Linux performance" report: what the helper found on the machine (src/shared/linuxFacts.ts), what it could do by
// itself (src/shared/linuxRaise.ts), and what would help that needs the user: a group with a limits file or rtkit
// (root, so only commands to copy), the power profile and PipeWire's buffer (a button each, run only on a click, with
// the undo). Pure, so every case is tested per distribution on Windows.
//
// Measured by ear on a slow Linux PC (doc/ARCHITECTURE.md "Audio thread of the engine"): the power profile
// `performance` and PipeWire's buffer at 1024 frames helped clearly; real-time on the main thread too.
//
// To change the behavior, add a case to linuxAdvice.test.ts first.
import { type DistroFamily, niceFloor, type PipewireSettings, type ThreadLimits } from './linuxFacts.ts';
import { linuxRaise, type LinuxRaise, raiseLabel } from './linuxRaise.ts';
import { type LimitGroup, rootSections, type RootSection } from './linuxSetup.ts';

/** Everything the report is made from. Missing parts were not found or not readable. */
export interface LinuxFacts {
	distro: { name: string; family: DistroFamily };
	kernel: { release: string; realtime: boolean };
	/** VS Code runs in a Flatpak or a Snap: its renderers may not be ours to see or raise. */
	sandbox?: 'flatpak' | 'snap';
	cpu: { model: string; threads: number };
	user: { name: string; groups: string[]; listedIn: string[] };
	/** The groups a file of `/etc/security/limits.d` gives real-time or nice. */
	limitGroups: LimitGroup[];
	/** The limits of a renderer, else of the extension host: both come from the same session. */
	limits?: ThreadLimits;
	limitsOf: 'renderer' | 'extension host';
	tools: { chrt: boolean; busctl: boolean; pwMetadata: boolean; powerprofilesctl: boolean };
	rtkit: boolean;
	sound: 'pipewire' | 'pulseaudio' | 'alsa';
	pipewire?: { settings: PipewireSettings; stream?: { frames: number; rate: number } };
	power?: { profile: string; source: 'powerprofilesctl' | 'platform_profile' | 'governor' };
	/** `strdltn.engine.highPriority`. */
	enabled: boolean;
	/** `strdltn.engine.latency` as a label. */
	latency: string;
	/** The threads raised so far, by kind; undefined before a song played. */
	raised?: { audio: number; main: number };
	/** A song played and its audio thread was not found: what the walk through `/proc` saw (src/shared/linuxProcesses.ts). */
	notFound?: string;
}

/** A button: a tool run with execFile on a click, with the command that undoes it, or a setting of ours. */
export type LinuxAction =
	| { id: 'power'; label: string; what: string; run: [string, string[]]; undo: [string, string[]] }
	| { id: 'quantum'; label: string; what: string; run: [string, string[]]; undo: [string, string[]] }
	| { id: 'latency'; label: string; what: string; value: 'playback' };

/** `raised` only once a thread was raised; `ready` while the route is real-time and no song has been raised yet. */
export type LinuxState = 'raised' | 'ready' | 'not found' | 'limited' | 'needs setup' | 'not possible' | 'off';

export interface LinuxAdvice {
	state: LinuxState;
	/** One sentence for the notification and the Welcome tab. */
	summary: string;
	findings: string[];
	helps: string[];
	actions: LinuxAction[];
	root: RootSection[];
	/** Worth a notification: nothing can be raised, the power profile saves power, or PipeWire's buffer is small. */
	notify: boolean;
}

/** PipeWire's buffer the helper proposes, in frames: 1024 helped on the slow Linux PC where 512 broke up. */
export const QUANTUM = 1024;

/** The buffer PipeWire plays at: forced, else the smallest a VS Code stream asks for. */
export function playingQuantum(pipewire: LinuxFacts['pipewire']): { frames: number; rate: number; forced: boolean } | undefined {
	const rate = pipewire?.settings.rate || pipewire?.stream?.rate || 48000;
	const forced = pipewire?.settings.forceQuantum;
	if (forced) return { frames: forced, rate, forced: true };
	return pipewire?.stream ? { ...pipewire.stream, forced: false } : undefined;
}

const ms = (frames: number, rate: number) => `${Math.round((frames / rate) * 10000) / 10} ms`;

function stateOf(facts: LinuxFacts, audio: LinuxRaise): LinuxState {
	if (facts.sandbox) return 'not possible';
	if (!facts.enabled) return 'off';
	if (audio.how === 'none') return 'needs setup';
	if (facts.notFound !== undefined) return 'not found';
	if (audio.how === 'rr') return facts.raised?.audio ? 'raised' : 'ready';
	return 'limited';
}

function machineLines(facts: LinuxFacts): string[] {
	const quantum = playingQuantum(facts.pipewire);
	const pipewire = facts.pipewire ? `, ${quantum ? `buffer ${quantum.frames} frames (${ms(quantum.frames, quantum.rate)})${quantum.forced ? ', forced' : ''}` : 'buffer unknown (no song plays)'}` : '';
	return [
		`${facts.distro.name} (${facts.distro.family}), kernel ${facts.kernel.release}${facts.kernel.realtime ? ', real-time' : ''}${facts.sandbox ? `, VS Code in a ${facts.sandbox === 'flatpak' ? 'Flatpak' : 'Snap'}` : ''}`,
		`CPU ${facts.cpu.model}, ${facts.cpu.threads} threads; power profile ${facts.power ? `${facts.power.profile} (${facts.power.source})` : 'unknown'}`,
		`sound ${facts.sound}${pipewire}`,
		`user ${facts.user.name}, groups ${facts.user.groups.join(' ') || 'none'}; rtkit ${facts.rtkit ? 'yes' : 'no'}; chrt ${facts.tools.chrt ? 'yes' : 'no'}`,
		facts.limits ? `limits of the ${facts.limitsOf}: real-time priority up to ${facts.limits.rtprio.soft}, nice down to ${Math.min(0, niceFloor(facts.limits))}` : 'limits: not readable',
	];
}

function threadLines(facts: LinuxFacts, audio: LinuxRaise, main: LinuxRaise): string[] {
	if (facts.sandbox) return [`threads: not raised, VS Code runs in a ${facts.sandbox === 'flatpak' ? 'Flatpak' : 'Snap'}, whose renderers strdltn cannot raise`];
	if (!facts.enabled) return ['threads: not raised, strdltn.engine.highPriority is off'];
	const plan = `audio thread ${raiseLabel(audio)}, main thread ${raiseLabel(main)}`;
	const raised = facts.raised ? `; raised so far: ${facts.raised.audio} audio and ${facts.raised.main} main threads` : '';
	if (facts.notFound !== undefined) return [`threads: ${plan}${raised}; a song played and no renderer with an audio thread was found`, facts.notFound];
	return [`threads: ${plan}${raised || '; no song has played yet'}`];
}

/** The proposals for the power profile and PipeWire's buffer. */
function userActions(facts: LinuxFacts): LinuxAction[] {
	const actions: LinuxAction[] = [];
	const profile = facts.power?.source === 'powerprofilesctl' ? facts.power.profile : undefined;
	if (profile && profile !== 'performance' && facts.tools.powerprofilesctl) {
		actions.push({ id: 'power', label: 'Power profile: performance', what: `Sets the whole computer's power profile from ${profile} to performance (powerprofilesctl set performance). Undo sets ${profile} again.`, run: ['powerprofilesctl', ['set', 'performance']], undo: ['powerprofilesctl', ['set', profile]] });
	}
	const quantum = playingQuantum(facts.pipewire);
	if (quantum && quantum.frames < QUANTUM && facts.tools.pwMetadata) {
		const before = String(facts.pipewire?.settings.forceQuantum ?? 0);
		actions.push({ id: 'quantum', label: `PipeWire buffer: ${QUANTUM}`, what: `Makes PipeWire play every program's sound with a ${QUANTUM}-frame buffer (pw-metadata -n settings 0 clock.force-quantum ${QUANTUM}) until you undo it or PipeWire restarts. All sound on the computer comes later by the extra buffer.`, run: ['pw-metadata', ['-n', 'settings', '0', 'clock.force-quantum', String(QUANTUM)]], undo: ['pw-metadata', ['-n', 'settings', '0', 'clock.force-quantum', before]] });
	}
	if (quantum && quantum.frames < QUANTUM && facts.latency !== 'playback') {
		actions.push({ id: 'latency', label: 'strdltn latency: playback', what: 'Sets strdltn.engine.latency to playback: only strdltn\'s songs ask for a larger buffer, from the next song tab opened.', value: 'playback' });
	}
	return actions;
}

/** Why a group the account has did not give VS Code its limits. */
function groupLines(facts: LinuxFacts): string[] {
	const realtime = facts.limitGroups.filter((g) => g.rtprio > 0);
	const inSession = realtime.filter((g) => facts.user.groups.includes(g.group)).map((g) => g.group);
	const nextLogin = realtime.filter((g) => facts.user.listedIn.includes(g.group) && !facts.user.groups.includes(g.group)).map((g) => g.group);
	const lines: string[] = [];
	if (inSession.length) lines.push(`You are in ${inSession.join(', ')}, which may use real-time priority, but VS Code did not get the limits: it was started outside a login that applies /etc/security/limits.d. Start VS Code again from your desktop's menu.`);
	if (nextLogin.length) lines.push(`You were added to ${nextLogin.join(', ')} after this session started: log out and in again.`);
	return lines;
}

function helpLines(facts: LinuxFacts, state: LinuxState, actions: readonly LinuxAction[], root: readonly RootSection[]): string[] {
	const helps: string[] = [];
	if (state === 'not possible') helps.push('Install VS Code from your distribution\'s package or the .deb/.rpm/.tar.gz of code.visualstudio.com to let strdltn raise the song\'s threads.');
	if (state === 'needs setup') helps.push('Your account may not raise the song\'s threads.');
	if (state === 'not found') helps.push('strdltn looked for the playing song\'s audio thread in VS Code\'s renderers and did not find it, so nothing was raised. Keep the song playing and run "strdltn: Diagnostics": the "engine threads" block lists the threads strdltn sees.');
	if (state === 'limited') helps.push('Your account may lower the nice value of the song\'s threads but not give them real-time priority.');
	if (state === 'needs setup' || state === 'limited') helps.push(...groupLines(facts));
	if (root.length) helps.push('The commands below need root: run them yourself in a terminal (Copy commands).');
	for (const action of actions) helps.push(`Button "${action.label}": ${action.what}`);
	if (facts.power && facts.power.source !== 'powerprofilesctl' && /low-power|quiet|power-?save/.test(facts.power.profile)) helps.push(`The power profile is ${facts.power.profile}; a faster profile in your desktop's power settings lets the CPU run faster.`);
	helps.push('Keep the song\'s window in sight: Chromium lowers the priority of a covered window.');
	return helps;
}

/** The report for these facts. */
export function linuxAdvice(facts: LinuxFacts): LinuxAdvice {
	const tools = { chrt: facts.tools.chrt, rtkit: facts.rtkit && facts.tools.busctl };
	const audio = linuxRaise('audio', facts.limits, tools);
	const main = linuxRaise('main', facts.limits, tools);
	const state = stateOf(facts, audio);
	const actions = userActions(facts);
	const root = state === 'needs setup' || state === 'limited' ? rootSections(facts.distro.family, facts.limitGroups, facts.user, state === 'needs setup' && !facts.rtkit) : [];
	const quantum = actions.find((a) => a.id === 'quantum');
	const saver = facts.power?.profile === 'power-saver';
	return {
		state,
		summary: summaryOf(state, saver, quantum ? playingQuantum(facts.pipewire) : undefined),
		findings: [...machineLines(facts), ...threadLines(facts, audio, main)],
		helps: helpLines(facts, state, actions, root),
		actions,
		root,
		notify: state === 'needs setup' || state === 'not found' || saver || !!quantum,
	};
}

function summaryOf(state: LinuxState, saver: boolean, quantum: { frames: number; rate: number } | undefined): string {
	const first = {
		raised: 'strdltn gives a playing song\'s audio thread real-time priority.',
		ready: 'strdltn can give a playing song\'s audio thread real-time priority.',
		'not found': 'strdltn found no audio thread of the playing song to raise.',
		limited: 'strdltn can raise a playing song\'s threads a little, not to real-time priority.',
		'needs setup': 'strdltn cannot raise a playing song\'s threads: your account is not allowed to.',
		'not possible': 'strdltn cannot raise a playing song\'s threads in a Flatpak or Snap VS Code.',
		off: 'strdltn does not raise a playing song\'s threads (strdltn.engine.highPriority is off).',
	}[state];
	const more = [saver ? 'the power profile is power-saver' : '', quantum ? `PipeWire plays with a ${quantum.frames}-frame buffer (${ms(quantum.frames, quantum.rate)})` : ''].filter(Boolean);
	const lead = state === 'raised' || state === 'ready' || state === 'limited' ? 'It may still break up' : 'Also';
	return more.length ? `${first} ${lead}: ${more.join(' and ')}. The details say what helps.` : first;
}

/** The "Linux performance" block of Diagnostics, and the text of "Show details". */
export function adviceLines(advice: LinuxAdvice): string[] {
	const lines = [`Linux performance: ${advice.state}`, ...advice.findings.map((line) => `  ${line}`)];
	if (advice.helps.length) lines.push('  what would help:', ...advice.helps.map((line) => `  - ${line}`));
	for (const section of advice.root) {
		lines.push(`  ${section.title} (run in a terminal; each needs your password):`);
		for (const step of section.steps) lines.push(`    ${step.command}`, `      # ${step.what} Undo: ${step.undo}`);
	}
	return lines;
}
