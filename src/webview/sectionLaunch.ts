// Moves a playing song in time without an evaluation: a scene launch (to a section, at the next boundary of the song's
// launch quantization, src/shared/quantize.ts) and a seek (at once). As in Live's Session, a launched scene stays: at its
// end the song goes back to its start, until another scene is launched, a seek, a stop or `release` (Back to
// Arrangement). The loop brace of the Arrangement does the same with any bars, and waits while a scene stays. Upstream's Cyclist (@strudel/core 1.2.6) has no API for either, so both set the fields it reads on its
// next tick. The same code runs where the song sounds: the song's webview, or the engine page (src/engine/), which a silent
// webview follows by its clock.
import { launchTarget, sectionAt, songBars, songSections } from '../shared/arrangement.ts';
import { parseArrangement } from '../shared/controls.ts';
import type { FromWebview } from '../shared/protocol';
import { nextBoundary, type Quantize, songQuantize, switchSpans } from '../shared/quantize.ts';

/** The members of upstream's pattern this file uses. The package ships no types. */
interface Pat {
	queryArc(begin: unknown, end: unknown, controls?: unknown): unknown[];
	early(cycles: number): Pat;
}

/** The fields of upstream's Cyclist that a launch and a seek read and set. */
export interface MovableScheduler {
	started?: boolean;
	now(): number;
	pattern: Pat;
	lastBegin: unknown;
	lastEnd: unknown;
	num_ticks_since_cps_change: number;
	num_cycles_at_cps_change: unknown;
}

export interface SectionLaunchDeps {
	scheduler(): MovableScheduler | undefined;
	/** The code that plays: the last evaluation went well, or there would be nothing to launch. */
	code(): string;
	post(message: Extract<FromWebview, { type: 'jump' }>): void;
	/** A scene launches the whole row: every part follows the song again. */
	clearClips(): void;
	/** The song's time line moves by `cycles`: the clips launched by hand move with it, so they play on. */
	shiftClips(cycles: number): void;
	/** The scheduler moved: its clock goes out again. */
	moved(): void;
	/** True while the song sounds in the engine page: it moves there, and this scheduler follows its clock. */
	follows?(): boolean;
}

/** `again`: the scene that stays, or the loop (`loop`), goes back to its start. */
type Jump = { section: number; at: number; to: number; again?: boolean; loop?: boolean };

/** Bars of the song that play again and again. */
export interface LoopBars {
	start: number;
	bars: number;
}

export class SectionLaunch {
	/** A launch waiting for its bar: from cycle `at` of the scheduler's timeline the song plays from cycle `to`. */
	private pending: Jump | undefined;
	/** The section that is repeated. */
	private held: { section: number; label: string; to: number } | undefined;
	private looped: LoopBars | undefined;
	/** The scheduler's own pattern, kept behind its property `pattern` once a launch was asked for. */
	private inner: Pat | undefined;
	private view: { inner: Pat; view: Pat } | undefined;
	private readonly deps: SectionLaunchDeps;

	constructor(deps: SectionLaunchDeps) {
		this.deps = deps;
	}

	/** The song's own pattern behind the scheduler's, once a launch was asked for: what a query of the song reads. */
	get songPattern(): Pat | undefined {
		return this.inner;
	}

	/** The cycle the launch that waits lands on. */
	get landsAt(): number | undefined {
		return this.pending?.again ? undefined : this.pending?.at;
	}

	/**
	 * Jumps to a section at the next boundary, as a scene launch of Live's Session view does. A seek moves at once and
	 * cuts into a beat; this lands on the boundary. The cyclist asks `this.pattern.queryArc(begin, end)` once a tick and times
	 * each hap by `hap.whole.begin` against its anchor. So for the one tick whose span holds the boundary, the pattern
	 * answers with the old place up to it and the new section after it, shifted onto the old timeline: every hap is
	 * on time. After that tick the scheduler is moved to the new place, as `seek` does, and the next tick goes on from
	 * there. The property `pattern` stays a getter, so an evaluation while the launch waits keeps it. `now`: the song has
	 * just started for this scene, so it goes there at once.
	 */
	launch(section: number, now = false, quantize?: Quantize): void {
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started) return;
		if (this.deps.follows?.()) return this.deps.clearClips();
		this.drop();
		this.deps.clearClips();
		const code = this.deps.code();
		const at = nextBoundary(Number(scheduler.now()), Number(scheduler.lastEnd), quantize ?? songQuantize(code));
		const to = launchTarget(songSections(parseArrangement(code).sections), section, at);
		if (to === undefined) return;
		if (now) {
			// A song that has started inside the scene stays where it is: its first notes are on their way.
			if (sectionAt(songSections(parseArrangement(code).sections), Number(scheduler.lastEnd)) !== section) moveTo(scheduler, to, to);
			this.watch(scheduler);
			this.land(scheduler, { section, at: to, to });
			return;
		}
		this.pending = { section, at, to };
		this.watch(scheduler);
		this.deps.post({ type: 'jump', state: 'queued', ...this.pending });
	}

	/**
	 * The scene from its start at the next bar line, whatever the song's quantization, for a take that is recorded into it
	 * (audioTakes.ts). The cycle it lands on and the scene's bars; undefined when the song does not play here.
	 */
	launchForTake(section: number): { at: number; bars: number } | undefined {
		const scene = songSections(parseArrangement(this.deps.code()).sections)[section];
		this.launch(section, false, '1bar');
		return scene && this.pending && !this.pending.again ? { at: this.pending.at, bars: scene.cycles } : undefined;
	}

	/** A launch that waits is dropped. The scene that stays goes on staying. */
	private drop(): void {
		if (this.pending && !this.pending.again) this.deps.post({ type: 'jump', state: 'dropped', ...this.pending });
		this.pending = undefined;
	}

	/** Nothing waits and no scene stays any more: the song plays on from where it is. After a stop, from bar 1. */
	release(): void {
		this.drop();
		const held = this.held;
		this.held = undefined;
		if (held) this.deps.post({ type: 'jump', state: 'released', section: held.section, at: 0, to: 0 });
		this.goAround();
	}

	/**
	 * The loop brace, or none. As in Live the song does not jump: it plays on, and goes back each time it comes to the
	 * loop's end. The loop stays over a stop: the host sends it again with each start.
	 */
	loop(range: LoopBars | undefined): void {
		this.looped = range;
		if (this.pending?.loop) this.pending = undefined;
		this.goAround();
	}

	/** Waits for the next time the song comes to the end of the loop. */
	private goAround(): void {
		const scheduler = this.deps.scheduler();
		const range = this.looped;
		if (!range || !scheduler?.started || this.held !== undefined || this.pending || this.deps.follows?.()) return;
		const now = Number(scheduler.lastEnd);
		const total = songBars(songSections(parseArrangement(this.deps.code()).sections));
		const end = range.start + range.bars;
		// A song that got shorter has no such bars any more.
		if (total && end > total) return;
		let at = total ? Math.floor(now / total) * total + end : end;
		if (at <= now + 1e-9) at += total;
		if (at <= now) return;
		this.pending = { section: -1, at, to: at - range.bars, again: true, loop: true };
		this.watch(scheduler);
	}

	/** The song is at the start of a launched scene: the views hear of it, and it will come back here. */
	private land(scheduler: MovableScheduler, jump: Jump): void {
		if (!jump.again) this.deps.post({ type: 'jump', state: 'landed', section: jump.section, at: jump.at, to: jump.to });
		this.deps.moved();
		if (jump.loop) return this.goAround();
		const sections = parseArrangement(this.deps.code()).sections;
		const section = sections[jump.section];
		// A song that says nowhere how long it is plays on, and so does one whose scene was taken out while it played.
		if (!section || !(section.cycles > 0)) return this.release();
		const to = launchTarget(sections, jump.section, Number(scheduler.lastEnd)) ?? jump.to;
		this.held = { section: jump.section, label: section.label, to };
		if (!this.pending) this.pending = { section: jump.section, at: to + section.cycles, to, again: true };
	}

	/**
	 * The song was evaluated, and its new pattern plays from cycle `lands` (undefined: from the next tick). An edit can move the
	 * scene that stays: scenes typed after a song of one scene make every later pass of it a bar of some other scene. So
	 * the song goes on in the same scene, at the same bar of it, where the new song has it.
	 */
	evaluated(lands: number | undefined): void {
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started || this.deps.follows?.()) return;
		const { sections } = parseArrangement(this.deps.code());
		const { pending, held } = this;
		if (pending && !pending.again) {
			this.pending = { ...pending, to: launchTarget(songSections(sections), pending.section, pending.at) ?? pending.to };
			return;
		}
		if (!held || !pending) return;
		// By name, as a scene typed before it moves its number.
		const section = sections[held.section]?.label === held.label ? held.section : sections.findIndex((one) => one.label === held.label);
		const found = sections[section];
		// Renamed or taken out: its way back finds what is there now.
		if (!found || !(found.cycles > 0)) return;
		const at = Math.min(pending.at, lands ?? Number(scheduler.lastEnd));
		const start = launchTarget(sections, section, at) ?? held.to;
		if (section === held.section && start === held.to) {
			if (at < start + found.cycles) this.pending = { ...pending, at: start + found.cycles };
			return;
		}
		this.pending = { section, at, to: start + ((at - held.to) % found.cycles), again: section === held.section };
	}

	/**
	 * Cyclist queries from `lastEnd` and, on the tick after `num_ticks_since_cps_change` is 0, re-anchors itself at
	 * `lastEnd` and that tick's time. Setting only the anchor left the next query to begin where it was and run to the
	 * anchor plus all the ticks since the last tempo change: a click went to the wrong bar.
	 */
	seek(cycle: number): void {
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started || !Number.isFinite(cycle) || this.deps.follows?.()) return;
		this.release();
		if (this.pending?.loop) this.pending = undefined;
		moveTo(scheduler, Math.max(0, cycle), Math.max(0, cycle));
		this.goAround();
		this.deps.moved();
	}

	private watch(scheduler: MovableScheduler): void {
		if (Object.getOwnPropertyDescriptor(scheduler, 'pattern')?.get) return;
		this.inner = scheduler.pattern;
		Object.defineProperty(scheduler, 'pattern', {
			configurable: true,
			get: () => (this.pending && this.inner ? this.jumpPattern(scheduler, this.inner) : this.inner),
			set: (value: Pat) => {
				this.inner = value;
			},
		});
	}

	/** The scheduler's pattern with `queryArc` answering across the boundary of the pending launch. */
	private jumpPattern(scheduler: MovableScheduler, inner: Pat): Pat {
		if (this.view && this.view.inner === inner) return this.view.view;
		const view = Object.create(inner) as Pat;
		view.queryArc = (begin: unknown, end: unknown, controls?: unknown) => {
			const jump = this.pending;
			if (!jump) return inner.queryArc(begin, end, controls);
			const spans = switchSpans(Number(begin), Number(end), jump.at);
			const before = spans.old ? inner.queryArc(spans.old[0], spans.old[1], controls) : [];
			if (!spans.next) return before;
			this.pending = undefined;
			const offset = jump.to - jump.at;
			this.deps.shiftClips(offset);
			// `early(offset)` plays at cycle c what the song plays at c + offset: the section, on the old timeline.
			const after = inner.early(offset).queryArc(spans.next[0], spans.next[1], controls);
			// After the cyclist has timed this tick's haps by its anchors, not before.
			queueMicrotask(() => {
				moveTo(scheduler, Number(begin) + offset, Number(end) + offset);
				this.land(scheduler, jump);
			});
			return [...before, ...after];
		};
		this.view = { inner, view };
		return view;
	}
}

function moveTo(scheduler: MovableScheduler, begin: number, end: number): void {
	scheduler.lastBegin = begin;
	scheduler.lastEnd = end;
	scheduler.num_ticks_since_cps_change = 0;
	scheduler.num_cycles_at_cps_change = end;
}
