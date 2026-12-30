// Record and Render in the engine page: the song webview's own SongTakes (src/webview/songTakes.ts) on the page's
// engine. The file goes to the extension host as raw parts of about 1 MB (src/shared/takeAssembly.ts), each read from
// the recorder's blocks as it is sent, so the end of a take of minutes is no long task on the thread that runs the
// scheduler. Each take has the number the host gave it, which says whose song it is even after the page moved on to
// another song.
import type { TakeInfo, TakeKind } from '../shared/takeAssembly';
import type { Recorder } from '../webview/recorder';
import { SongTakes, type TakeRange, type TakeScheduler } from '../webview/songTakes';

/** 262144 frames: 1 MB of 16-bit stereo, about 5.5 s at 48 kHz, read in a few ms. */
const PART_FRAMES = 1 << 18;

export interface PageTakesDeps {
	scheduler(): TakeScheduler | undefined;
	/** The code that plays now: Record plays it if the song stopped meanwhile. */
	code(): string;
	play(code: string): Promise<unknown>;
	stop(): void;
	warn(message: string): void;
	part(take: number, part: number, bytes: Uint8Array): Promise<boolean>;
	done(take: number, info: TakeInfo): Promise<boolean>;
	failed(take: number, kind: TakeKind, error: string): void;
}

type Answer = { ok: boolean; error?: string };

export class PageTakes {
	private readonly takes: SongTakes;
	/** The take in progress and the code it plays. */
	private current: { take: number; kind: TakeKind; code: string } | undefined;

	constructor(private readonly deps: PageTakesDeps) {
		this.takes = new SongTakes({
			scheduler: deps.scheduler,
			play: async () => {
				await deps.play(this.current?.code ?? deps.code());
			},
			stop: deps.stop,
			wake: () => Promise.resolve(),
			log: (level, message) => (level === 'warn' ? deps.warn(message) : console.info(message)),
			clickWhere: 'the engine page',
			done: (kind, takes, range) => this.send(kind, takes, range),
			failed: (kind, message) => this.fail(kind, message),
		});
	}

	get recording(): boolean {
		return this.takes.recording;
	}

	get rendering(): boolean {
		return this.takes.rendering;
	}

	/** On: take `take` starts recording what plays. Off: it ends, and its file goes to the host. */
	record(take: number, on: boolean): Answer {
		if (!on) {
			if (this.current?.take === take && this.current.kind === 'record') void this.takes.record(false);
			return { ok: true };
		}
		if (this.current) return { ok: false, error: `a ${this.current.kind} is already on` };
		this.current = { take, kind: 'record', code: this.deps.code() };
		void this.takes.record(true);
		return { ok: true };
	}

	/** `code` from its first cycle for `cycles`, with the speakers off; the answer comes before the render ends. */
	render(take: number, code: string, cycles: number): Answer {
		if (this.current?.kind === 'render') return { ok: false, error: 'a render is already on' };
		// The host ends a recording before a render: one still on here is dropped without a file, as in the webview.
		this.current = { take, kind: 'render', code };
		void this.takes.render(cycles);
		return { ok: true };
	}

	/** The song stopped (Stop, or another song took the page over): a recording ends with what it has, as Stop does, and a render without a file. */
	stopped(): void {
		this.takes.stopped();
		if (this.current?.kind === 'record' && this.takes.recording) void this.takes.record(false);
	}

	private fail(kind: TakeKind, message: string): void {
		const current = this.current;
		this.current = undefined;
		if (current) this.deps.failed(current.take, kind, message);
	}

	/** The take a part at a time, then what the file is. */
	private async send(kind: TakeKind, takes: Recorder, range: TakeRange): Promise<void> {
		const current = this.current;
		this.current = undefined;
		const finished = takes.finish(range.from, range.count);
		if (!current) return;
		try {
			let peak = 0;
			let index = 0;
			for (const part of finished.parts(PART_FRAMES)) {
				peak = Math.max(peak, part.peak);
				if (!(await this.deps.part(current.take, index++, part.bytes))) throw new Error('the extension host did not take a part of the file');
			}
			const seconds = range.seconds ?? finished.frames / finished.rate;
			if (!(await this.deps.done(current.take, { kind, frames: finished.frames, rate: finished.rate, peak, seconds }))) throw new Error('the extension host did not take the file');
		} catch (error) {
			this.deps.failed(current.take, kind, String((error as Error)?.message ?? error));
		}
	}
}
