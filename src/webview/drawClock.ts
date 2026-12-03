// Every visual of a song (`.scope()`, `.pianoroll()`, `all(...)` painters) and the highlight of the code run on one
// animation frame loop of ours, so the page can pause them and stop them.
//
// Upstream (@strudel/draw 1.2.6) gives each `Pattern.draw` its own requestAnimationFrame loop, kept in a map of the
// module that only `cleanupDraw` reaches, and `cleanupDraw(clear, replId)` stops only the loops whose id starts with
// the REPL's id: a painter of `all(...)` has the default id 1 and draws on after Stop. The highlight runs on the
// Drawer's Framer, a loop of its own. Upstream is not patched: `Pattern.prototype.draw` is replaced with the same
// logic on our loop (the step is src/shared/drawFrame.ts), and the Drawer's Framer is started and stopped on it. Both
// query the pattern a quarter cycle ahead (AheadQuery), not on every frame.
import { AheadQuery, type AheadHap, frameDue, frameStep, keptAtStart } from '../shared/drawFrame';

type FrameJob = (time: number) => void;

interface DrawPattern {
	queryArc(begin: number, end: number): AheadHap[];
}

type Painter = (haps: AheadHap[], time: number, target: number, pattern: DrawPattern) => void;

interface DrawOptions {
	id?: unknown;
	lookbehind?: number;
	lookahead?: number;
}

export interface DrawCore {
	Pattern: { prototype: object };
	getTime(): number;
}

export interface Framer {
	onFrame(time: number): void;
	onError(error: unknown): void;
	start(): void;
	stop(): void;
}

const DRAWER = 'drawer';

export class DrawClock {
	private readonly jobs = new Map<string, FrameJob>();
	private readonly memory = new Map<string, AheadHap[]>();
	/** The painters of the code before the evaluation that runs now; those it does not draw again end after it. */
	private before: Set<string> | undefined;
	private frame = 0;
	private paused = false;
	private fps = 60;
	private lastDrawn: number | undefined;

	constructor(
		private readonly core: DrawCore,
		private readonly warn: (message: string) => void,
	) {}

	/** Puts `Pattern.prototype.draw` and the Drawer's Framer on this loop, the Framer running `frame`. Once per page. */
	install(framer: Framer, frame: (time: number) => void = (time) => framer.onFrame(time)): void {
		const paint = (pattern: DrawPattern, painter: Painter, options?: DrawOptions) => this.paint(pattern, painter, options ?? {});
		// A function, not an arrow: upstream calls it as a method, with the pattern as `this`.
		(this.core.Pattern.prototype as { draw: unknown }).draw = function (this: DrawPattern, painter: Painter, options?: DrawOptions) {
			paint(this, painter, options);
			return this;
		};
		framer.start = () =>
			this.add(DRAWER, (time) => {
				try {
					frame(time);
				} catch (error) {
					framer.onError(error);
				}
			});
		framer.stop = () => this.jobs.delete(DRAWER);
	}

	/** While paused nothing draws and no frame is asked for; the visuals pick up where the song is on resume. */
	setPaused(paused: boolean): void {
		if (this.paused === paused) return;
		this.paused = paused;
		if (!paused) this.request();
	}

	/** At most `fps` frames a second for every painter and the highlight (`strdltn.visuals.frameRate`). */
	setFrameRate(fps: number): void {
		this.fps = fps;
	}

	/** An evaluation starts: the painters of the code as it was are noted. */
	evaluating(): void {
		this.before = new Set([...this.jobs.keys()].filter((id) => id !== DRAWER));
	}

	/**
	 * The evaluation ended. When it went well, a painter the new code did not draw again ends; after an error the old
	 * pattern plays on, and so do its painters.
	 */
	evaluated(ok: boolean): void {
		if (ok) for (const id of this.before ?? []) this.jobs.delete(id);
		this.before = undefined;
	}

	/** Stop: every painter ends, and what they kept is let go. The next play evaluates the song, which starts them. */
	stopPainters(): void {
		for (const id of [...this.jobs.keys()]) if (id !== DRAWER) this.jobs.delete(id);
		this.memory.clear();
	}

	private paint(pattern: DrawPattern, painter: Painter, options: DrawOptions): void {
		const id = String(options.id ?? 1);
		const key = `draw:${id}`;
		const window = { lookahead: options.lookahead ?? 0, lookbehind: Math.abs(options.lookbehind ?? 0) };
		const start = Math.max(this.core.getTime(), 0);
		this.before?.delete(key);
		this.jobs.delete(key);
		const kept = keptAtStart(this.memory.get(id) ?? [], start);
		this.memory.set(id, kept.concat(pattern.queryArc(start, start + window.lookahead).filter((hap) => hap.hasOnset())));
		let last: number | undefined;
		const ahead = new AheadQuery<AheadHap>();
		const query = (begin: number, end: number) => pattern.queryArc(begin, end);
		this.add(key, () => {
			const now = this.core.getTime();
			const step = frameStep(this.memory.get(id) ?? [], now, last, window, (begin, end) => ahead.take(pattern, query, begin, end));
			this.memory.set(id, step.haps);
			last = step.last;
			painter(step.haps, now, step.target, pattern);
		});
	}

	private add(id: string, job: FrameJob): void {
		this.jobs.set(id, job);
		this.request();
	}

	private request(): void {
		if (!this.frame && !this.paused && this.jobs.size) this.frame = requestAnimationFrame(this.loop);
	}

	private readonly loop = (time: number): void => {
		this.frame = 0;
		if (this.paused || !this.jobs.size) return;
		this.frame = requestAnimationFrame(this.loop);
		if (!frameDue(time, this.lastDrawn, this.fps)) return;
		this.lastDrawn = time;
		for (const [id, job] of [...this.jobs]) {
			try {
				job(time);
			} catch (error) {
				// Upstream's loop of a painter that throws ends there; so does ours, and the others go on.
				this.jobs.delete(id);
				this.warn(`draw error in ${id}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	};
}
