// The rows of the performance check (src/shared/performanceCheck.ts) about the song's threads and, on Linux, the
// limits that allow raising them: what strdltn did to each thread, and for a thread it could not raise, why and what
// the user can run. strdltn never runs a root command: "fix now" raises the threads found until VS Code restarts,
// "fix for good" gives the account the limits (src/shared/linuxSetup.ts), each with its undo.
//
// To change the behavior, add a case to performanceCheck.test.ts first.
import { groupLines, type LinuxFacts } from './linuxAdvice.ts';
import { niceFloor } from './linuxFacts.ts';
import { LINUX_TARGET, linuxRaise, type LinuxRaise, raiseLabel } from './linuxRaise.ts';
import { type RootSection, rootSections } from './linuxSetup.ts';
import type { CheckFacts, CheckRow, CheckState, ThreadOutcome } from './performanceCheck.ts';

type Kind = 'audio' | 'main';

const LABEL: Record<Kind, string> = { audio: 'Audio thread', main: 'Main thread' };
const FAMILY: Record<LinuxFacts['distro']['family'], string> = { arch: 'Arch', debian: 'Debian and Ubuntu', fedora: 'Fedora', other: 'any distribution' };

const row = (kind: Kind, state: CheckState, value: string, more: Pick<CheckRow, 'hint' | 'explain'> = {}): CheckRow => ({ label: LABEL[kind], state, value, ...more });

/**
 * The root one-liner that raises every audio thread of VS Code's renderers and their main threads, in plain POSIX sh
 * through `sudo sh -c` so it runs from any login shell. It matches the renderers by their executable: VS Code's own
 * build is `/usr/share/code/code`, not `electron`, so the path of this VS Code goes in where it is a plain path.
 */
export function raiseAllCommand(exe: string): string {
	const pattern = /^[\w./+-]+$/.test(exe) ? exe : '*electron*';
	const audio = LINUX_TARGET.audio.rr;
	const main = LINUX_TARGET.main.rr;
	return `sudo sh -c 'for f in /proc/[0-9]*/task/*/comm; do case "$(cat "$f" 2>/dev/null)" in "Semi-Realtime A"|"Realtime AudioW") p=\${f#/proc/}; p=\${p%%/*}; t=\${f%/comm}; t=\${t##*/}; case "$(readlink /proc/$p/exe)" in ${pattern}) chrt -r -p ${audio} "$t" && chrt -r -p ${main} "$p" && echo "raised renderer $p: audio thread $t RR ${audio}, main thread $p RR ${main}";; esac;; esac; done'`;
}

/** A section's steps as commands to paste, each with its undo as a comment. */
function stepLines(section: RootSection): string[] {
	return section.steps.map((step) => `  ${step.command}   # undo: ${step.undo}`);
}

/** "Fix for good": the account's limits, by distribution; or why the limits it has did not reach VS Code. */
function forGood(linux: LinuxFacts): string[] {
	const [realtime] = rootSections(linux.distro.family, linux.limitGroups, linux.user, false);
	if (realtime) return [`Fix for good (${FAMILY[linux.distro.family]}; log out and in after):`, ...stepLines(realtime)];
	const why = groupLines(linux);
	return why.length ? [`Fix for good: ${why.join(' ')}`] : [];
}

function linuxPlan(kind: Kind, linux: LinuxFacts): LinuxRaise {
	return linuxRaise(kind, linux.limits, { chrt: linux.tools.chrt, rtkit: linux.rtkit && linux.tools.busctl });
}

/** Why and how for a Linux thread strdltn could not raise, or raised only to a nice value. */
function linuxFix(kind: Kind, f: CheckFacts, linux: LinuxFacts, outcome: ThreadOutcome | undefined): string[] {
	const plan = linuxPlan(kind, linux);
	const why = plan.how === 'none' ? `Why: your account may not raise it: ${plan.why}.` : plan.how === 'rr' ? `Why: the kernel refused${outcome?.error ? ` (${outcome.error})` : ''}.` : 'Why: your account may lower its nice value but not give it real-time priority.';
	const rr = LINUX_TARGET[kind].rr;
	const now = outcome ? ['Fix now, until VS Code restarts (as root):', `  sudo chrt -r -p ${rr} ${kind === 'main' ? outcome.pid : outcome.tid}`] : [];
	return [why, ...now, ...(kind === 'audio' || f.threads.audio?.ok ? forGood(linux) : ['Fix for good: as for the audio thread.'])];
}

function notFoundRow(kind: Kind, f: CheckFacts): CheckRow {
	const explain = ['Why: strdltn did not find the playing song\'s audio thread among VS Code\'s renderers, so it raised nothing.'];
	if (f.linux) explain.push('Fix now (as root), raises every audio thread of this VS Code and its main thread:', `  ${raiseAllCommand(f.exe)}`);
	explain.push('Then keep the song playing and run "strdltn: Diagnostics": its "engine threads" block lists the threads strdltn sees; paste it into an issue.');
	return row(kind, 'fail', 'not found', { hint: 'Keep the song playing and copy this check into an issue.', explain: kind === 'audio' ? explain : ['Why: found only with the audio thread, see above.'] });
}

function windowsFix(outcome: ThreadOutcome): string[] {
	return [
		`Why: Windows refused SetThreadPriority on thread ${outcome.tid} of process ${outcome.pid}${outcome.error ? ` (${outcome.error})` : ''}.`,
		'Fix: close every song tab and play again; if it stays, set strdltn.experimental.engineHost to browser: the engine page has real-time priority by itself.',
	];
}

function raisedRow(kind: Kind, f: CheckFacts, outcome: ThreadOutcome): CheckRow {
	const value = `${outcome.level}, raised by strdltn (thread ${outcome.tid})`;
	const linux = f.linux;
	if (!linux || linuxPlan(kind, linux).how === 'rr') return row(kind, 'ok', value);
	return row(kind, 'warn', `${value}, not real-time`, { hint: 'Real-time priority needs a group with a limits file.', explain: linuxFix(kind, f, linux, outcome) });
}

function refusedRow(kind: Kind, f: CheckFacts, outcome: ThreadOutcome): CheckRow {
	const value = `refused${outcome.error ? `, ${outcome.error}` : ''}; still ${outcome.level} (thread ${outcome.tid})`;
	const hint = f.linux ? 'Give your account real-time priority (below).' : 'Play again, or try the engine page.';
	return row(kind, 'fail', value, { hint, explain: f.linux ? linuxFix(kind, f, f.linux, outcome) : windowsFix(outcome) });
}

/** Why there is no way to raise threads here: a skip where strdltn never does, a failure where it should. */
function unavailableRow(kind: Kind, f: CheckFacts): CheckRow {
	const t = f.threads;
	if (f.linux?.sandbox) {
		const where = f.linux.sandbox === 'flatpak' ? 'Flatpak' : 'Snap';
		return row(kind, 'fail', `not possible, VS Code runs in a ${where}`, { hint: 'Install VS Code from a package of your distribution or of code.visualstudio.com.', explain: [`Why: a ${where} VS Code's renderers are not visible to strdltn, so it cannot raise their threads.`, 'Fix: install VS Code from your distribution\'s package or the .deb/.rpm/.tar.gz of code.visualstudio.com.'] });
	}
	if (f.platform !== 'win32' && f.platform !== 'linux') return row(kind, 'skip', `strdltn cannot raise threads on ${f.platform}`);
	const explain = kind === 'main' ? ['Why and fix: as for the audio thread.'] : [`Why: ${t.missing}.`, 'Fix: install the strdltn build for this platform, or set strdltn.experimental.engineHost to browser: the engine page has real-time priority by itself.'];
	return row(kind, 'fail', `not possible: ${t.missing}`, { hint: 'Try the engine page.', explain });
}

/** A level below Normal: every other thread of the machine goes first. Linux shows SCHED_IDLE and SCHED_BATCH. */
const LOW_LEVEL = /^(Idle|Lowest|BelowNormal|SCHED_IDLE|SCHED_BATCH)/;

/**
 * The engine page's main thread, where its scheduler runs: strdltn does not raise it, and a tick it runs late drops a
 * slot (strdltn: Measure audio counts them). Its level is the one the thread list reads, not assumed.
 */
function pageMainRow(f: CheckFacts): CheckRow {
	const main = f.engine.pageThread?.main;
	const tail = 'in the engine page, not raised: its scheduler runs there; strdltn: Measure audio counts the slots it drops';
	if (!main?.level) return row('main', 'info', `level not read, ${tail}`);
	if (!LOW_LEVEL.test(main.level)) return row('main', 'info', `${main.level}, ${tail}`);
	return row('main', 'warn', `${main.level}, ${tail}`, {
		hint: 'The scheduler runs below the normal level: a busy machine can make it late.',
		explain: ['Why: every other thread of the machine goes before this one, and a tick that runs late drops a slot of every part.', 'Then: run "strdltn: Measure audio" while the song plays: its dropped slots say whether it is heard.'],
	});
}

/**
 * The songs sound in the engine page, a top-level page: Chromium makes its audio thread real-time by itself and strdltn
 * raises nothing. What matters there is that the thread is the real-time one.
 */
function pageThreadRow(kind: Kind, f: CheckFacts): CheckRow {
	if (kind === 'main') return pageMainRow(f);
	const thread = f.engine.pageThread;
	if (!thread) return row(kind, 'skip', 'the engine page has no audio thread yet (no song has played there), or its threads cannot be listed on this OS');
	const value = `${thread.name}${thread.level ? `, ${thread.level}` : ''}, in the engine page`;
	if (/^Realtime/.test(thread.name)) return row(kind, 'ok', `${value}, real-time by Chromium`);
	return row(kind, 'warn', value, {
		hint: "The engine page's audio thread is not the real-time one.",
		explain: ["Why: Chromium gives the real-time thread only to a top-level page; this one looks like a frame's.", 'Then: run "strdltn: Diagnostics" while the song plays and paste its "engine threads" block into an issue.'],
	});
}

/** The row of one thread of the playing song. */
export function threadRow(kind: Kind, f: CheckFacts): CheckRow {
	const t = f.threads;
	if (t.remote) return row(kind, 'skip', `not raised in a remote window (${t.remote})`);
	if (!t.setting) return row(kind, 'skip', 'strdltn.engine.highPriority is off');
	if (t.elsewhere) return pageThreadRow(kind, f);
	if (!t.available || f.linux?.sandbox) return unavailableRow(kind, f);
	const outcome = t[kind];
	if (outcome?.ok) return raisedRow(kind, f, outcome);
	if (outcome) return refusedRow(kind, f, outcome);
	if (t.notFound) return notFoundRow(kind, f);
	const plan = f.linux && linuxPlan(kind, f.linux);
	if (plan?.how === 'none') return row(kind, 'fail', `cannot be raised: ${plan.why}`, { hint: 'Give your account real-time priority (below).', explain: linuxFix(kind, f, f.linux as LinuxFacts, undefined) });
	return row(kind, 'skip', `no song has played yet${plan ? `; would be ${raiseLabel(plan)}` : ''}`);
}

function limitRow(label: string, state: CheckState, value: string, hint?: string): CheckRow {
	return { label, state, value, ...(hint ? { hint } : {}) };
}

/** On Linux the limits, groups and rtkit that allow a raise; elsewhere one row that says they do not apply. */
export function limitRows(f: CheckFacts): CheckRow[] {
	const linux = f.linux;
	if (!linux) return [limitRow('Limits', 'skip', f.platform === 'linux' ? 'not read in a remote window' : `Linux only (on ${f.platform} strdltn needs no limits)`)];
	if (linux.sandbox) return [limitRow('Limits', 'skip', `not used, VS Code runs in a ${linux.sandbox === 'flatpak' ? 'Flatpak' : 'Snap'}`)];
	const limits = linux.limits;
	if (!limits) return [limitRow('Limits', 'warn', 'not readable', 'Run "strdltn: Diagnostics" and paste it into an issue.')];
	const rtprio = limits.rtprio.soft;
	const floor = Math.min(0, niceFloor(limits));
	const realtime = rtprio >= LINUX_TARGET.audio.rr;
	const rtkit = linux.rtkit && linux.tools.busctl;
	const of = `of the ${linux.limitsOf}`;
	const groups = linux.limitGroups.filter((g) => g.rtprio >= LINUX_TARGET.audio.rr);
	const inSession = groups.filter((g) => linux.user.groups.includes(g.group)).map((g) => g.group);
	const nextLogin = groups.filter((g) => linux.user.listedIn.includes(g.group) && !linux.user.groups.includes(g.group)).map((g) => g.group);
	const groupValue = `${linux.user.groups.join(' ') || 'none'}${groups.length ? `; real-time by limits file: ${groups.map((g) => `${g.group} (${g.rtprio})`).join(', ')}` : ''}`;
	return [
		limitRow('RLIMIT_RTPRIO', realtime ? 'ok' : floor < 0 || rtkit ? 'warn' : 'fail', `${rtprio} ${of}${realtime ? '' : `, real-time needs ${LINUX_TARGET.audio.rr}`}`, realtime ? undefined : 'Join a group with real-time priority (see Audio thread).'),
		limitRow('RLIMIT_NICE', floor < 0 ? 'ok' : realtime ? 'info' : 'warn', `${limits.nice.soft} ${of}, nice down to ${floor}`),
		nextLogin.length && !realtime
			? limitRow('Groups', 'warn', groupValue, `You were added to ${nextLogin.join(', ')} after this session started: log out and in again.`)
			: limitRow('Groups', inSession.length ? 'ok' : realtime ? 'info' : 'fail', groupValue, inSession.length || realtime ? undefined : 'Join a group with real-time priority (see Audio thread).'),
		limitRow('rtkit', rtkit ? 'ok' : 'info', rtkit ? 'installed' : `not installed${realtime ? ' (not needed with real-time)' : ''}`),
	];
}
