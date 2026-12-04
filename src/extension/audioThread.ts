// The audio thread of a playing engine page at real-time priority (strdltn.engine.highPriority), as a top-level
// page has it in Chromium and a webview has not, and its main thread, where the scheduler runs, above the other
// pages. Why, and what it measured: src/shared/audioThread.ts.
//
// Needs the audio helper (src/extension/audioHelper.ts); without it a song plays as before. The threads live as long
// as the page's AudioContext, so a song is done once; a page loaded again has new threads and is done again on its
// next play. Nothing happens in a remote window: the renderer is on another machine than this extension host.
import * as vscode from 'vscode';
import { liftPlan, type NamedThread } from '../shared/audioThread';
import { engineThreadLines, priorityName } from '../shared/engineThreads';
import type { AudioHelper } from './audioHelper';
import type { Session } from './session';
import { WindowsThreads } from './windowsThreads';

export const HIGH_PRIORITY_SETTING = 'strdltn.engine.highPriority';

/** The page makes its worklet thread with its first sound: the first look comes this long after Play, ms. */
const FIRST_LOOK_MS = 1000;
/** An audio thread not found yet (the page still loads its sounds) is looked for again this much later, ms. */
const RETRY_MS = 2000;
const TRIES = 6;


export class AudioThread implements vscode.Disposable {
	/** The sessions whose threads were raised, or were looked for as often as it is worth. */
	private done = new WeakSet<Session>();
	/** The threads raised, by thread id: a look finds them again while other songs start. */
	private raised = new Map<number, { pid: number; kind: 'audio' | 'main' }>();
	private threads: WindowsThreads | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private tries = 0;
	private failed = false;
	private disposed = false;

	constructor(
		private readonly helper: AudioHelper,
		private readonly output: vscode.OutputChannel,
		private readonly sessions: () => Iterable<Session>,
		/** True while the songs sound in the engine page, a top-level page whose audio thread needs no help. */
		private readonly elsewhere: () => boolean = () => false,
	) {}

	private get enabled(): boolean {
		return !this.disposed && !this.failed && !this.elsewhere() && this.helper.available && vscode.workspace.getConfiguration().get<boolean>(HIGH_PRIORITY_SETTING, true);
	}

	/** Something played or stopped: a song that plays and was not done yet gets a look. */
	follow(): void {
		if (!this.enabled || this.timer || !this.waiting().length) return;
		this.tries = 0;
		this.schedule(FIRST_LOOK_MS);
	}

	/** A page loaded again has new threads. */
	forget(session: Session): void {
		this.done.delete(session);
	}

	/** For the integration test: the threads raised, with their process. A thread of a page that closed may still be listed. */
	state(): { pid: number; tid: number; kind: 'audio' | 'main' }[] {
		return [...this.raised].map(([tid, thread]) => ({ tid, ...thread }));
	}

	/** For the integration test: every thread of VS Code's renderers named for an AudioWorklet, only read. Undefined without the helper. */
	workletThreads(): NamedThread[] | undefined {
		const threads = this.helper.available ? this.load() : undefined;
		return threads?.childThreads(process.ppid).filter((thread) => thread.name.includes('AudioWorklet'));
	}

	/** The "engine threads" block of Diagnostics, or one line saying why there is none. */
	report(): string[] {
		if (process.platform !== 'win32') return ['engine threads: not listed, the audio helper is for Windows only'];
		if (vscode.env.remoteName) return [`engine threads: not listed in a remote window (${vscode.env.remoteName}): the pages run on another machine`];
		if (!this.helper.available || !this.helper.binary()) return ['engine threads: not listed, the audio helper is not installed (strdltn: Download the audio helper...)'];
		const threads = this.load();
		if (!threads) return ['engine threads: not listed, the audio helper did not load (see the lines "audio thread:" above)'];
		try {
			const listed = threads.childThreads(process.ppid).map((t) => ({ ...t, priority: threads.priorityOf(t.tid) }));
			return engineThreadLines(listed, new Set(this.raised.keys()));
		} catch (error) {
			return [`engine threads: not listed, ${String(error)}`];
		}
	}

	dispose(): void {
		this.disposed = true;
		clearTimeout(this.timer);
	}

	private waiting(): Session[] {
		return [...this.sessions()].filter((s) => s.started && s.ready && !this.done.has(s));
	}

	private schedule(ms: number): void {
		this.timer = setTimeout(() => {
			this.timer = undefined;
			this.look();
		}, ms);
	}

	/** The helper, loaded on first use. Undefined while it is not installed or when it does not load. */
	private load(): WindowsThreads | undefined {
		if (this.threads) return this.threads;
		const binary = this.helper.binary();
		if (!binary) return undefined;
		try {
			this.threads = new WindowsThreads(binary);
		} catch (error) {
			this.failed = true;
			this.output.appendLine(`audio thread: the audio helper did not load (${String(error)}); songs play without it`);
		}
		return this.threads;
	}

	private look(): void {
		const waiting = this.waiting();
		const threads = this.enabled && waiting.length ? this.load() : undefined;
		if (!threads) return;
		this.tries++;
		const lifted = this.lift(threads);
		// No call says which page a thread belongs to: with an audio thread raised per playing song, each one has its own.
		const playing = [...this.sessions()].filter((s) => s.started && s.ready).length;
		if (lifted >= playing || this.tries >= TRIES) {
			for (const session of waiting) this.done.add(session);
			if (lifted < playing) this.output.appendLine(`audio thread: ${lifted} of ${playing} playing songs have a real-time audio thread after ${TRIES} looks`);
			this.follow();
		} else if (!this.disposed) this.schedule(RETRY_MS);
	}

	/** Raises the threads of every page that plays; returns how many audio threads are real-time now. */
	private lift(threads: WindowsThreads): number {
		let audio = 0;
		try {
			for (const lift of liftPlan(threads.childThreads(process.ppid))) {
				const result = threads.setPriority(lift.tid, lift.priority);
				const ok = result?.after === lift.priority;
				if (ok && lift.kind === 'audio') audio++;
				if (ok && this.raised.has(lift.tid)) continue;
				if (ok) this.raised.set(lift.tid, { pid: lift.pid, kind: lift.kind });
				const was = result ? priorityName(result.before) : 'not readable';
				this.output.appendLine(`audio thread: the ${lift.kind} thread ${lift.tid} of process ${lift.pid} was ${was}, ${ok ? `is ${priorityName(lift.priority)} now` : 'could not be raised'}`);
			}
		} catch (error) {
			this.output.appendLine(`audio thread: ${String(error)}`);
		}
		return audio;
	}
}
