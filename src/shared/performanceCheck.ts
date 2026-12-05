// `strdltn: Performance check`: one line per thing that decides whether a song plays without breaking up, each with a
// mark, for every OS. The same rows are the modal, the text of its Copy button and the "performance check" block of
// Diagnostics, so the three never disagree. The rows of the threads and of the Linux limits, with what to run when
// they fail, are in src/shared/performanceThreads.ts.
//
// The marks are two letters in brackets so the columns line up in a monospace paste and nothing depends on a font
// having a check or a cross glyph (VS Code's modal uses the system font).
//
// To change the behavior, add a case to performanceCheck.test.ts first.
import type { PagePerf } from './diagnostics.ts';
import type { PageThread } from './engineThreads.ts';
import { frameMs, type LinuxFacts, playingQuantum, QUANTUM } from './linuxAdvice.ts';
import { limitRows, threadRow } from './performanceThreads.ts';
import { savesPower } from './windowsPower.ts';

export type CheckState = 'ok' | 'fail' | 'warn' | 'info' | 'skip';

export const MARKS: Record<CheckState, string> = { ok: '[ok]', fail: '[ko]', warn: '[wr]', info: '[in]', skip: '[--]' };

export interface CheckRow {
	label: string;
	state: CheckState;
	value: string;
	/** One line on what to do, on a row that failed or warns. */
	hint?: string;
	/** Why it failed and what to run, line by line; a line that starts with two spaces is a command to paste. */
	explain?: string[];
}

/** The last raise of one kind of thread (src/extension/audioThread.ts). */
export interface ThreadOutcome {
	ok: boolean;
	/** The level after a raise that worked, before one that failed: `SCHED_RR 8`, `TimeCritical`. */
	level: string;
	pid: number;
	tid: number;
	error?: string;
}

/** What the thread raiser knows: the setting, why it cannot work, and what it did. */
export interface ThreadStatus {
	/** `strdltn.engine.highPriority`. */
	setting: boolean;
	remote?: string;
	/** The songs sound in the engine page, a top-level page with this priority by itself. */
	elsewhere: boolean;
	/** This machine has a way to raise threads and it loaded. */
	available: boolean;
	/** Why there is no way, when not available. */
	missing: string;
	/** A song played and its threads were looked for to the end. */
	played: boolean;
	/** A song played and its audio thread was not found. */
	notFound: boolean;
	audio?: ThreadOutcome;
	main?: ThreadOutcome;
}

/** Everything the check is made from. */
export interface CheckFacts {
	identity: string;
	/** ISO time of the check. */
	at: string;
	app: string;
	vscode: string;
	electron?: string;
	chrome?: string;
	platform: string;
	arch: string;
	/** The OS for a person: the distribution on Linux, `Windows 10.0.26300`. */
	os: string;
	kernel: { release: string; realtime?: boolean };
	cpu: { model: string; threads: number };
	/** Linux: power-profiles-daemon, the ACPI platform profile or the CPU governor; Windows: the power plan. */
	power?: { profile: string; source: 'powerprofilesctl' | 'platform_profile' | 'governor' | 'powercfg' };
	threads: ThreadStatus;
	/** The Linux report's facts, on Linux in a local window. */
	linux?: LinuxFacts;
	/** VS Code's executable, for the root command that raises every audio thread by hand. */
	exe: string;
	/**
	 * Where the songs sound and the playing song's output. `pageThread`: the engine page's audio thread and its main
	 * thread, by name and level, when the songs sound there (the only renderer with an AudioWorklet thread then).
	 */
	engine: { host: 'webview' | 'browser'; latency: string; page?: PagePerf & { song: string }; pageThread?: PageThread };
	/** The strdltn views in sight that draw while the song plays. */
	views: string[];
}

/** Underruns a minute of sound that only warn: one now and then is a click, more is a song that breaks up. */
export const UNDERRUNS_WARN_PER_MINUTE = 2;

const row = (label: string, state: CheckState, value: string, more: Pick<CheckRow, 'hint' | 'explain'> = {}): CheckRow => ({ label, state, value, ...more });

function systemRows(f: CheckFacts): CheckRow[] {
	const linux = f.platform === 'linux';
	const kernel = linux && f.kernel.realtime ? row('Kernel', 'ok', `${f.kernel.release}, real-time`) : row('Kernel', 'info', `${f.kernel.release}${linux ? ', not real-time (not needed)' : ''}`);
	return [
		row('strdltn', 'info', f.identity),
		row('Editor', 'info', `${f.app} ${f.vscode}`),
		row('Electron', 'info', `Electron ${f.electron ?? '?'}, Chromium ${f.chrome ?? '?'}`),
		row('OS', 'info', `${f.os}, ${f.platform} ${f.arch}`),
		kernel,
		row('CPU', 'info', `${f.cpu.model}, ${f.cpu.threads} threads`),
	];
}

function powerFix(power: NonNullable<CheckFacts['power']>): string[] {
	const why = 'Why: the power profile keeps the CPU slow, and an audio thread that is late breaks up the sound.';
	if (power.source === 'powerprofilesctl') return [why, 'Fix now (no root; or the button "Power profile: performance"):', `  powerprofilesctl set performance   # undo: powerprofilesctl set ${power.profile}`];
	if (power.source === 'powercfg') return [why, 'Fix now (no administrator needed):', '  powercfg /setactive SCHEME_BALANCED   # undo: powercfg /setactive SCHEME_MAX'];
	return [why, 'Fix: choose Performance or Balanced in your desktop\'s power settings.'];
}

function powerRow(f: CheckFacts): CheckRow {
	const power = f.power;
	if (!power) return f.platform === 'linux' ? row('Power profile', 'info', 'unknown (no power-profiles-daemon, platform profile or governor)') : row('Power profile', 'skip', f.platform === 'win32' ? 'powercfg did not answer' : `not read on ${f.platform}`);
	const value = `${power.profile} (${power.source})`;
	if (power.source === 'governor') return row('Power profile', 'info', `${value}, the CPU governor only`);
	if (savesPower(power.profile)) return row('Power profile', 'warn', value, { hint: 'Set the power profile to performance or balanced.', explain: powerFix(power) });
	return row('Power profile', 'ok', value);
}

function soundRow(f: CheckFacts): CheckRow {
	const linux = f.linux;
	if (!linux) return row('Sound server', 'skip', f.platform === 'win32' ? 'Windows audio in shared mode, not read' : `not read on ${f.platform}`);
	if (linux.sound !== 'pipewire') return row('Sound server', 'info', linux.sound === 'pulseaudio' ? 'PulseAudio' : 'ALSA');
	const quantum = playingQuantum(linux.pipewire);
	if (!quantum) return row('Sound server', 'info', 'PipeWire, buffer unknown (no song plays)');
	const value = `PipeWire, buffer ${quantum.frames} frames (${frameMs(quantum.frames, quantum.rate)})${quantum.forced ? ', forced' : ''}`;
	if (quantum.frames >= QUANTUM) return row('Sound server', 'ok', value);
	const before = linux.pipewire?.settings.forceQuantum ?? 0;
	return row('Sound server', 'warn', value, {
		hint: `Force PipeWire's buffer to ${QUANTUM}, or set strdltn.engine.latency to playback.`,
		explain: [
			`Why: PipeWire plays every program at the smallest buffer one asks for, and ${quantum.frames} frames leave the audio thread ${frameMs(quantum.frames, quantum.rate)} per buffer.`,
			`Fix now, for every program until PipeWire restarts (no root; or the button "PipeWire buffer: ${QUANTUM}"):`,
			`  pw-metadata -n settings 0 clock.force-quantum ${QUANTUM}   # undo: pw-metadata -n settings 0 clock.force-quantum ${before}`,
			'Or for strdltn only: set strdltn.engine.latency to playback (from the next song tab opened).',
		],
	});
}

function engineRows(f: CheckFacts): CheckRow[] {
	const page = f.engine.page;
	const ms = (value: number | undefined) => (value === undefined ? '?' : `${value} ms`);
	const buffer = page ? `; base latency ${ms(page.baseLatencyMs)}, output latency ${ms(page.outputLatencyMs)} (${page.song}${f.engine.host === 'browser' ? ', in the engine page' : ''})` : '; no song plays';
	return [
		row('Engine output buffer', 'info', `strdltn.engine.latency ${f.engine.latency}${buffer}`),
		row('Engine host', 'info', f.engine.host === 'browser' ? 'engine page (strdltn.experimental.engineHost browser)' : 'song webview'),
		underrunRow(f),
	];
}

const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

function underrunRow(f: CheckFacts): CheckRow {
	const page = f.engine.page;
	if (!page) return row('Underruns', 'skip', 'no song plays');
	if (page.underruns === undefined) return row('Underruns', 'skip', 'not reported (no playbackStats)');
	const played = page.playedS ?? 0;
	if (played < 1) return row('Underruns', 'skip', 'the song has not sounded yet');
	// Per minute of sound, at least a minute: two underruns in the first seconds are not "a hundred a minute".
	const rate = page.underruns / Math.max(1, played / 60);
	const value = `${page.underruns} in ${duration(played)} of sound (${rate.toFixed(1)} a minute)`;
	if (!page.underruns) return row('Underruns', 'ok', value);
	return row('Underruns', rate <= UNDERRUNS_WARN_PER_MINUTE ? 'warn' : 'fail', value, {
		hint: 'Fix the rows marked [ko] and [wr] above first.',
		explain: [
			'Why: an underrun is a buffer the audio thread did not fill in time: a click or a gap in the sound.',
			`Then: a larger buffer, strdltn.engine.latency playback (${f.engine.host === 'browser' ? 'from the next time the engine page opens' : 'from the next song tab opened'}); and hide the Faders and the stage while the song plays.`,
		],
	});
}

/** The rows, in their fixed order. */
export function checkRows(f: CheckFacts): CheckRow[] {
	return [
		...systemRows(f),
		powerRow(f),
		threadRow('audio', f),
		threadRow('main', f),
		...limitRows(f),
		soundRow(f),
		...engineRows(f),
		row('Views drawing', 'info', f.views.length ? f.views.join(', ') : 'none'),
	];
}

/** The rows as text: `[ok] Label:   value`, the labels padded to one column, the hint and the explanation under a row. */
export function checkLines(rows: readonly CheckRow[]): string[] {
	const width = Math.max(...rows.map((r) => r.label.length)) + 1;
	const lines: string[] = [];
	for (const r of rows) {
		lines.push(`${MARKS[r.state]} ${`${r.label}:`.padEnd(width)} ${r.value}`);
		for (const line of [...(r.hint ? [r.hint] : []), ...(r.explain ?? [])]) lines.push(`     ${line}`);
	}
	return lines;
}

/** One sentence: how many rows failed and warn. */
export function checkSummary(rows: readonly CheckRow[]): string {
	const failed = rows.filter((r) => r.state === 'fail').length;
	const warned = rows.filter((r) => r.state === 'warn').length;
	if (!failed && !warned) return 'strdltn performance check: nothing failed.';
	const parts = [failed ? `${failed} failed` : '', warned ? `${warned} warning${warned === 1 ? '' : 's'}` : ''].filter(Boolean);
	return `strdltn performance check: ${parts.join(', ')}.`;
}

/** The text of Copy: the build and the time first, the rows, then `extra` (the engine threads block of Diagnostics). */
export function checkText(f: Pick<CheckFacts, 'identity' | 'at'>, rows: readonly CheckRow[], extra: readonly string[]): string {
	return ['strdltn performance check', f.identity, f.at, '', ...checkLines(rows), ...(extra.length ? ['', ...extra] : [])].join('\n');
}
