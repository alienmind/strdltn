// The "engine threads" block of `strdltn: Diagnostics`: every renderer process that has an AudioWorklet thread, and in
// it each thread with its priority and whether strdltn raised it (src/extension/audioThread.ts). On a locked-down
// machine it shows what was found, what was raised and what was missed; a thread Chromium renamed shows as a warning.
//
// To change the behavior, add a case to engineThreads.test.ts first.
import { isAudioThread, isMainThread, LINUX_AUDIO_THREAD_NAMES, type NamedThread } from './audioThread.ts';

/** A thread as the block lists it: its name and its priority now, undefined when it cannot be read. */
export interface EngineThread extends NamedThread {
	/** The Windows priority. */
	priority?: number;
	/** The level as text, in place of the Windows priority: `SCHED_RR 8`, `nice -10` on Linux. */
	label?: string;
}

/** The names Chromium gives the audio thread: in a frame (a webview), and in a top-level page; Linux cuts them. */
export const AUDIO_THREAD_NAMES: readonly string[] = ['Semi-Realtime AudioWorklet thread', 'Realtime AudioWorklet thread', ...LINUX_AUDIO_THREAD_NAMES];

/** At most this many threads a process: a renderer has about 30, so a longer list is cut to stay readable. */
export const MAX_THREADS = 40;

const PRIORITY_NAMES: Record<number, string> = { [-15]: 'Idle', [-2]: 'Lowest', [-1]: 'BelowNormal', 0: 'Normal', 1: 'AboveNormal', 2: 'Highest', 15: 'TimeCritical' };

/** Windows' name of a thread priority, or the number. */
export function priorityName(value: number): string {
	return PRIORITY_NAMES[value] ?? String(value);
}

/** A thread named like an audio thread but not one of Chromium's two names: Chromium renamed it, or added another. */
export function renamedAudioThread(name: string): boolean {
	return isAudioThread(name) && !AUDIO_THREAD_NAMES.includes(name);
}

/** The block: one heading per process with an audio thread, its threads (audio thread and main thread first), and the warnings. */
export function engineThreadLines(threads: readonly EngineThread[], raised: ReadonlySet<number>, max = MAX_THREADS): string[] {
	const pids = [...new Set(threads.filter((t) => isAudioThread(t.name)).map((t) => t.pid))];
	if (!pids.length) return ['engine threads: no renderer process has an AudioWorklet thread (no song has played since its page loaded)'];
	const rank = (t: EngineThread) => (isAudioThread(t.name) ? 0 : isMainThread(t) ? 1 : 2);
	const lines: string[] = [];
	for (const pid of pids) {
		const own = threads.filter((t) => t.pid === pid).sort((a, b) => rank(a) - rank(b) || a.tid - b.tid);
		lines.push(`engine threads (process ${pid}):`);
		const width = Math.max(...own.slice(0, max).map((t) => (t.name || '(no name)').length));
		for (const t of own.slice(0, max)) {
			const name = (t.name || '(no name)').padEnd(width);
			const priority = (t.label ?? (t.priority === undefined ? 'not readable' : priorityName(t.priority))).padEnd(12);
			lines.push(`  tid ${String(t.tid).padEnd(6)} ${name}  ${priority}${raised.has(t.tid) ? '  raised by strdltn' : ''}`.trimEnd());
		}
		if (own.length > max) lines.push(`  ... ${own.length - max} more threads`);
		for (const t of own.filter((x) => renamedAudioThread(x.name))) lines.push(`  warning: thread ${t.tid} is named "${t.name}", not a name strdltn knows: Chromium may have renamed its audio thread`);
	}
	return lines;
}

/** A thread by its name and its level as the thread list reads it; no level when it cannot be read. */
export interface ThreadLevel {
	name: string;
	level?: string;
}

/** The engine page's audio thread, and the main thread of the same renderer, where its scheduler runs. */
export interface PageThread extends ThreadLevel {
	main?: ThreadLevel;
}

function levelOf(thread: EngineThread): ThreadLevel {
	const level = thread.label ?? (thread.priority === undefined ? undefined : priorityName(thread.priority));
	return { name: thread.name, ...(level ? { level } : {}) };
}

/**
 * The engine page's audio thread among the AudioWorklet threads found, with its level: while the songs sound in the
 * engine page the silent webviews make no sound, so the page's is the real-time one, or the only one there is. The
 * main thread is read, not assumed: on Linux a renderer's main thread is often SCHED_IDLE.
 */
export function pageAudioThread(threads: readonly EngineThread[]): PageThread | undefined {
	const audio = threads.filter((t) => isAudioThread(t.name));
	const thread = audio.find((t) => t.name.startsWith('Realtime')) ?? audio[0];
	if (!thread) return undefined;
	const main = threads.find((t) => t.pid === thread.pid && !isAudioThread(t.name) && isMainThread(t));
	return { ...levelOf(thread), ...(main ? { main: levelOf(main) } : {}) };
}
