// The audio thread of a playing engine page at real-time priority (strdltn.engine.highPriority), as a top-level
// page has it in Chromium and a webview has not, and its main thread, where the scheduler runs, above the other
// pages. Why, and what it measured: src/shared/audioThread.ts.
//
// The OS part is a ThreadHost: on Windows the priority helper (src/extension/windowsThreads.ts), on Linux `/proc` and
// `chrt` (src/extension/linuxThreads.ts). Without one a song plays as before. The threads live as long as the page's
// AudioContext, so a song is done once; a page loaded again has new threads and is done again on its next play.
// Nothing happens in a remote window: the renderer is on another machine than this extension host.
import * as vscode from 'vscode';
import { isAudioThread, isMainThread, liftPlan, type NamedThread, type ThreadLift } from '../shared/audioThread';
import { type EngineThread, engineThreadLines, pageAudioThread, type PageThread } from '../shared/engineThreads';
import type { ThreadOutcome, ThreadStatus } from '../shared/performanceCheck';
import type { Session } from './session';

export const HIGH_PRIORITY_SETTING = 'strdltn.engine.highPriority';

/** One thread raised: its level before (where the host can read it) and after, as text, and whether it reached the target. */
export interface RaiseResult {
	before?: string;
	after: string;
	ok: boolean;
	/** Why it failed, when a call said so. */
	error?: string;
}

/** What raises the threads on one OS. */
export interface ThreadHost {
	/** The named threads of VS Code's renderers. */
	threads(): Promise<NamedThread[]>;
	/** Raises one thread; undefined when it cannot be opened or read. */
	raise(lift: ThreadLift): Promise<RaiseResult | undefined>;
	/** The threads with their level now, for Diagnostics. */
	levels(threads: readonly NamedThread[]): Promise<EngineThread[]>;
	/** What a fresh look at the processes saw, for a person, where the host can say: when no audio thread is found. */
	scan?(): Promise<string>;
}

/** Where the ThreadHost of this machine comes from, and why there is none. */
export interface ThreadSource {
	/** Whether this machine can have one at all. */
	readonly available: boolean;
	/** The host, made on first use. Undefined while it cannot be made; throws when it does not load. */
	load(): ThreadHost | undefined;
	/** The Diagnostics line when there is no host. */
	missing(): string;
}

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
	private host: ThreadHost | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private tries = 0;
	/** A look for a playing song ended with fewer audio threads raised than songs play. Cleared by the next raise. */
	private missed = false;
	/** The last raise of each kind of thread, for the performance check. */
	private readonly outcomes = new Map<'audio' | 'main', ThreadOutcome>();
	/** A song's threads were looked for to the end at least once. */
	private lookedOnce = false;
	private failed = false;
	private disposed = false;
	private readonly looked = new vscode.EventEmitter<void>();
	/** A song's threads were looked for and raised as far as they could be. */
	readonly onLooked = this.looked.event;

	constructor(
		private readonly source: ThreadSource,
		private readonly output: vscode.OutputChannel,
		private readonly sessions: () => Iterable<Session>,
		/** True while the songs sound in the engine page, a top-level page whose audio thread needs no help. */
		private readonly elsewhere: () => boolean = () => false,
	) {}

	private get enabled(): boolean {
		return !this.disposed && !this.failed && !this.elsewhere() && this.source.available && vscode.workspace.getConfiguration().get<boolean>(HIGH_PRIORITY_SETTING, true);
	}

	/** Something played or stopped: a song that plays and was not done yet gets a look. */
	follow(): void {
		// With nothing to raise a song still played: the Linux report waits for that, not for a raise.
		if (!this.enabled && !this.disposed && this.waiting().length) this.looked.fire();
		if (!this.enabled || this.timer || !this.waiting().length) return;
		this.tries = 0;
		this.schedule(FIRST_LOOK_MS);
	}

	/** A page loaded again has new threads. */
	forget(session: Session): void {
		this.done.delete(session);
	}

	/** The threads raised, with their process. A thread of a page that closed may still be listed. */
	state(): { pid: number; tid: number; kind: 'audio' | 'main' }[] {
		return [...this.raised].map(([tid, thread]) => ({ tid, ...thread }));
	}

	/** Whether a song played and its looks ended without its audio thread raised. */
	notFound(): boolean {
		return this.missed;
	}

	/** What happened to the threads so far, and why nothing could happen, for the performance check. */
	status(): ThreadStatus {
		return {
			setting: vscode.workspace.getConfiguration().get<boolean>(HIGH_PRIORITY_SETTING, true),
			...(vscode.env.remoteName ? { remote: vscode.env.remoteName } : {}),
			elsewhere: this.elsewhere(),
			available: this.source.available && !this.failed,
			missing: this.failed ? 'the thread helper did not load' : this.source.missing().replace(/^engine threads: not listed, /, ''),
			played: this.lookedOnce,
			notFound: this.missed,
			...Object.fromEntries(this.outcomes),
		};
	}

	/** For the integration test: every thread of VS Code's renderers named for an audio worklet, only read. Undefined without a host. */
	async workletThreads(): Promise<NamedThread[] | undefined> {
		const host = this.source.available ? this.load() : undefined;
		return (await host?.threads())?.filter((thread) => isAudioThread(thread.name));
	}

	/** The engine page's audio thread and main thread with their levels, for the performance check; undefined when threads cannot be listed. */
	async pageThread(): Promise<PageThread | undefined> {
		const host = this.source.available ? this.load() : undefined;
		if (!host) return undefined;
		try {
			const threads = await host.threads();
			const playing = new Set(threads.filter((t) => isAudioThread(t.name)).map((t) => t.pid));
			return pageAudioThread(await host.levels(threads.filter((t) => playing.has(t.pid) && (isAudioThread(t.name) || isMainThread(t)))));
		} catch (error) {
			this.output.appendLine(`audio thread: the engine page's threads were not listed: ${String(error)}`);
			return undefined;
		}
	}

	/** The "engine threads" block of Diagnostics, or one line saying why there is none. */
	async report(): Promise<string[]> {
		if (vscode.env.remoteName) return [`engine threads: not listed in a remote window (${vscode.env.remoteName}): the pages run on another machine`];
		const host = this.source.available ? this.load() : undefined;
		if (!host) return [this.failed ? 'engine threads: not listed, the thread helper did not load (see the lines "audio thread:" above)' : this.source.missing()];
		try {
			const threads = await host.threads();
			const lines = engineThreadLines(await host.levels(threads), new Set(this.raised.keys()));
			if (!threads.some((t) => isAudioThread(t.name)) && host.scan) lines.push(`  ${await host.scan()}`);
			return lines;
		} catch (error) {
			return [`engine threads: not listed, ${String(error)}`];
		}
	}

	dispose(): void {
		this.disposed = true;
		clearTimeout(this.timer);
		this.looked.dispose();
	}

	private waiting(): Session[] {
		return [...this.sessions()].filter((s) => s.started && s.ready && !this.done.has(s));
	}

	private schedule(ms: number): void {
		this.timer = setTimeout(() => {
			this.timer = undefined;
			void this.look();
		}, ms);
	}

	/** The host, made on first use. Undefined while it cannot be made or when it does not load. */
	private load(): ThreadHost | undefined {
		if (this.host || this.failed) return this.host;
		try {
			this.host = this.source.load();
		} catch (error) {
			this.failed = true;
			this.output.appendLine(`audio thread: the thread helper did not load (${String(error)}); songs play without it`);
		}
		return this.host;
	}

	private async look(): Promise<void> {
		const waiting = this.waiting();
		const host = this.enabled && waiting.length ? this.load() : undefined;
		if (!host) return;
		this.tries++;
		const lifted = await this.lift(host);
		// No call says which page a thread belongs to: with an audio thread raised per playing song, each one has its own.
		const playing = [...this.sessions()].filter((s) => s.started && s.ready).length;
		if (lifted >= playing || this.tries >= TRIES) {
			for (const session of waiting) this.done.add(session);
			this.missed = lifted < playing;
			this.lookedOnce = true;
			if (this.missed) this.output.appendLine(`audio thread: ${lifted} of ${playing} playing songs have a raised audio thread after ${TRIES} looks${await this.scanOf(host)}`);
			this.looked.fire();
			this.follow();
		} else if (!this.disposed) this.schedule(RETRY_MS);
	}

	/** The host's scan after "; ", or nothing where the host has none or it fails. */
	private async scanOf(host: ThreadHost): Promise<string> {
		try {
			return host.scan ? `; ${await host.scan()}` : '';
		} catch (error) {
			return `; the scan failed (${String(error)})`;
		}
	}

	/** Raises the threads of every page that plays; returns how many audio threads are raised now. */
	private async lift(host: ThreadHost): Promise<number> {
		let audio = 0;
		try {
			for (const lift of liftPlan(await host.threads())) {
				const result = await host.raise(lift);
				const ok = !!result?.ok;
				this.outcomes.set(lift.kind, { ok, level: (ok ? result?.after : result?.before) ?? 'not read', pid: lift.pid, tid: lift.tid, ...(result?.error ? { error: result.error } : {}) });
				if (ok && lift.kind === 'audio') audio++;
				if (ok && this.raised.has(lift.tid)) continue;
				if (ok) this.raised.set(lift.tid, { pid: lift.pid, kind: lift.kind });
				const now = ok ? `is ${result?.after} now` : `could not be raised${result?.error ? ` (${result.error})` : ''}`;
				const was = result?.before ? ` was ${result.before},` : '';
				this.output.appendLine(`audio thread: the ${lift.kind} thread ${lift.tid} of process ${lift.pid}${was} ${now}`);
			}
		} catch (error) {
			this.output.appendLine(`audio thread: ${String(error)}`);
		}
		return audio;
	}
}
