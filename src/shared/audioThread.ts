// The threads of an engine page that the sound depends on, and the helper that can raise them: for
// src/extension/audioThread.ts. Pure, so the choice of threads and the download are tested without Windows.
//
// Chromium renders a page's whole audio graph on its AudioWorklet thread once the page has a worklet (superdough
// always has). That thread is real-time only when the page is the outermost main frame; in an iframe, and a webview
// is one, it is the "Semi-Realtime AudioWorklet thread" at a display priority (AudioWorkletMessagingProxy::
// CreateWorkletThreadWithConstraints). Measured with demo-vanilla.strudel on 4 cores: about 600 output underruns in
// 64 bars with the thread as Chromium makes it, 4 after it was set to the priority a top-level page gets.
//
// The main thread of the same page runs the scheduler and is at Normal in a webview, below the other pages of the
// window. On the same 4 cores it dropped 157 slots of the scheduler in 28 bars at Normal and none in 33 bars at Highest.
//
// Node has no call for the priority of a thread on Windows. The helper is the Windows binary of Koffi (Niels
// Martignene, MIT), a foreign function interface, which the extension does not ship: the user downloads it, after a
// warning, from the npm tarball of the version pnpm-lock.yaml pins. Linux needs no helper: `/proc`, `os.setPriority`
// and `chrt` (src/extension/linuxThreads.ts).

/** A thread of a VS Code renderer, with the name Chromium gave it. */
export interface NamedThread {
	pid: number;
	tid: number;
	name: string;
}

/** A thread to raise: the audio thread to the priority of a top-level page, the main thread above the other pages. */
export interface ThreadLift {
	pid: number;
	tid: number;
	kind: 'audio' | 'main';
	/** The Windows priority. Linux decides by the renderer's limits (src/shared/linuxRaise.ts). */
	priority: number;
}

/** Windows' THREAD_PRIORITY_TIME_CRITICAL and THREAD_PRIORITY_HIGHEST. */
export const PRIORITY = { audio: 15, main: 2 } as const;

/**
 * Linux cuts a thread's name to 15 characters (`/proc/<pid>/task/<tid>/comm`): the audio thread of a frame and of a
 * top-level page as Linux shows them.
 */
export const LINUX_AUDIO_THREAD_NAMES: readonly string[] = ['Semi-Realtime A', 'Realtime AudioW'];

/** Chromium names the audio thread "Semi-Realtime AudioWorklet thread" in a frame, "...AudioWorklet thread" otherwise. */
export function isAudioThread(name: string): boolean {
	return name.includes('AudioWorklet') || LINUX_AUDIO_THREAD_NAMES.includes(name);
}

/**
 * The main thread of a renderer: named CrRendererMain on Windows. On Linux it keeps the process's name and its thread id
 * is the process id; on Windows a thread id never equals a process id (both come from one table), so the rule holds there.
 */
export function isMainThread(thread: NamedThread): boolean {
	return thread.name === 'CrRendererMain' || thread.tid === thread.pid;
}

/** The threads to raise: in each process that has an audio thread, that thread and the main thread. */
export function liftPlan(threads: readonly NamedThread[]): ThreadLift[] {
	const playing = new Set(threads.filter((t) => isAudioThread(t.name)).map((t) => t.pid));
	const plan: ThreadLift[] = [];
	for (const t of threads) {
		if (!playing.has(t.pid)) continue;
		if (isAudioThread(t.name)) plan.push({ pid: t.pid, tid: t.tid, kind: 'audio', priority: PRIORITY.audio });
		else if (isMainThread(t)) plan.push({ pid: t.pid, tid: t.tid, kind: 'main', priority: PRIORITY.main });
	}
	return plan;
}

/** The platforms the helper exists for: the thread priority calls are Windows ones. */
export const AUDIO_HELPER_KEYS = ['win32-x64', 'win32-arm64'] as const;
export type AudioHelperKey = (typeof AUDIO_HELPER_KEYS)[number];

/** The helper for a Node `(platform, arch)`, or undefined where there is none. */
export function audioHelperKey(platform: string, arch: string): AudioHelperKey | undefined {
	const key = `${platform}-${arch}`;
	return (AUDIO_HELPER_KEYS as readonly string[]).includes(key) ? (key as AudioHelperKey) : undefined;
}

/** The npm registry's tarball of Koffi's package for one platform. */
export function audioHelperTarballUrl(version: string, key: AudioHelperKey): string {
	return `https://registry.npmjs.org/@koromix/koffi-${key}/-/koffi-${key}-${version}.tgz`;
}

/** The binary inside that tarball. */
export function audioHelperTarEntry(key: AudioHelperKey): string {
	return `package/${key.replace('-', '_')}/koffi.node`;
}

/** Where the binary is kept, below the extension's global storage, as path parts. */
export function audioHelperStoreParts(version: string, key: AudioHelperKey): string[] {
	return ['native', `koffi-${version}`, key, 'koffi.node'];
}
