// An evaluation of a playing song that waits for the boundary of the song's launch quantization (`// @quantize`,
// src/shared/quantize.ts): the old pattern plays up to the boundary, the new one from it, as Live waits with a launch.
// With None the new pattern plays at once, from the first cycle the scheduler has not queried, as upstream does.
//
// Upstream's repl gives the new pattern to `scheduler.setPattern` (@strudel/core 1.2.6, repl.mjs), so that call is
// wrapped on the instance: the property `pattern` already has other watchers (sectionLaunch.ts, slotWatch.ts), and a
// second accessor on it would hide one of them. Only the call that follows `arm` waits; a render's own `setPattern`
// (songTakes.ts) does not. The scheduler gets a view of the new pattern whose `queryArc` answers across the boundary,
// as a scene launch does, and that answers from the new pattern alone once it landed. The Cyclist times each hap by
// `hap.whole.begin`, so an old note that starts before the boundary rings on, and a new one cut by it is not played.
import { type EvalTiming, nextBoundary, type Quantize, songMoved, songQuantize, switchSpans } from '../shared/quantize.ts';

/** The member of upstream's pattern this file uses. The package ships no types. */
export interface SwitchPat {
	queryArc(begin: unknown, end: unknown, controls?: unknown): unknown[];
}

/** The fields of upstream's Cyclist an evaluation that waits reads, and the call it wraps. */
export interface SwitchScheduler {
	started?: boolean;
	now(): number;
	lastEnd: unknown;
	setPattern(pattern: unknown, autostart?: boolean): unknown;
}

export interface EvalSwitchDeps {
	scheduler(): SwitchScheduler | undefined;
	/** The song's pattern as it plays now, under a scene launch's view of it. */
	playing(): SwitchPat | undefined;
}

type Waiting = { at: number; old: SwitchPat | undefined; last: number };

/** The Cyclist's own query, as it marks it: `{ _cps, cyclist: 'cyclist' }`. A drawer's query only reads. */
function fromCyclist(controls: unknown): boolean {
	return !!controls && typeof controls === 'object' && (controls as { cyclist?: unknown }).cyclist === 'cyclist';
}

export class EvalSwitch {
	private armed: Quantize | undefined;
	private waiting: Waiting | undefined;
	private readonly wrapped = new WeakSet<object>();
	private readonly deps: EvalSwitchDeps;

	constructor(deps: EvalSwitchDeps) {
		this.deps = deps;
	}

	/** Before an evaluation of `code`: the pattern it gives the scheduler waits for the song's boundary, unless `at` is `now` (an edit from a view). */
	arm(code: string, at: EvalTiming = 'boundary'): void {
		const scheduler = this.deps.scheduler();
		if (!scheduler) return;
		this.wrap(scheduler);
		this.armed = at === 'now' ? 'none' : songQuantize(code);
	}

	/** The cycle the waiting evaluation lands on, or undefined when none waits. */
	get landsAt(): number | undefined {
		return this.waiting?.at;
	}

	/** A stop: the next start plays the newest pattern from its first cycle. */
	drop(): void {
		this.armed = undefined;
		this.land();
	}

	private wrap(scheduler: SwitchScheduler): void {
		if (this.wrapped.has(scheduler)) return;
		this.wrapped.add(scheduler);
		const own = scheduler.setPattern.bind(scheduler);
		scheduler.setPattern = (pattern: unknown, autostart?: boolean) => own(this.take(scheduler, pattern as SwitchPat), autostart);
	}

	/** The pattern the scheduler holds from this call on: `next`, or a view that waits for the boundary. */
	private take(scheduler: SwitchScheduler, next: SwitchPat): SwitchPat {
		const value = this.armed;
		this.armed = undefined;
		// A second edit before the boundary: the pattern that is heard is still the first one's old.
		const old = this.waiting?.old ?? this.deps.playing();
		this.land();
		if (!value || value === 'none' || !scheduler.started || !old || typeof next?.queryArc !== 'function') return next;
		const last = Number(scheduler.lastEnd);
		const waiting: Waiting = { at: nextBoundary(Number(scheduler.now()), last, value), old, last };
		this.waiting = waiting;
		return this.view(scheduler, next, waiting);
	}

	private view(scheduler: SwitchScheduler, next: SwitchPat, waiting: Waiting): SwitchPat {
		const view = Object.create(next) as SwitchPat;
		view.queryArc = (begin: unknown, end: unknown, controls?: unknown) => {
			const old = waiting.old;
			if (this.waiting !== waiting || !old) return next.queryArc(begin, end, controls);
			const from = Number(begin);
			const to = Number(end);
			const cyclist = fromCyclist(controls);
			// A webview that only draws (the song sounds in the engine page) has no Cyclist queries: its clock says it.
			if ((cyclist && songMoved(from, waiting.last)) || Number(scheduler.now()) >= waiting.at) {
				this.land();
				return next.queryArc(begin, end, controls);
			}
			const spans = switchSpans(from, to, waiting.at);
			const haps = [...(spans.old ? old.queryArc(spans.old[0], spans.old[1], controls) : []), ...(spans.next ? next.queryArc(spans.next[0], spans.next[1], controls) : [])];
			if (cyclist) {
				if (to >= waiting.at) this.land();
				else waiting.last = to;
			}
			return haps;
		};
		return view;
	}

	/** The waiting evaluation is over: its view answers from the new pattern, and the old one is let go. */
	private land(): void {
		if (this.waiting) this.waiting.old = undefined;
		this.waiting = undefined;
	}
}
