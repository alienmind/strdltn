// Render-ahead, a spike (`strdltn.experimental.renderAhead`, doc/PERFORMANCE.md "Render-ahead"): while nothing live
// is in use, the song plays from audio rendered one to two segments (a bar, or two) ahead by an OfflineAudioContext
// (src/webview/offlineStream.ts), not from notes computed on the real-time audio thread. A song is a function of time,
// its randomness seeded by the cycle, so the next bars are known until the code changes.
//
// The switch is a handover at a cycle: the real-time scheduler (upstream's Cyclist) plays the notes before it, the
// renderer the notes from it on, and both ring out into superdough's output, so nothing is cut. The Cyclist keeps
// running while the buffers play, for the highlight, the painters and the clock; it only does not hand its notes to
// superdough. An edit is heard from the first segment rendered after it: 1 to 2 segments later.
//
// superdough plays into the context it holds (`setAudioContext`), one for the whole page. Rendering a segment hands it
// the offline context and controller for the notes of that segment, and back, all within one task: the calls run to
// their first await at once and the rest is microtasks, so no timer of the page (the Cyclist's tick) sees the offline
// context. A sample not loaded yet would await a fetch; the segment's samples are loaded before, with the page's own.
import * as strudelWebaudio from '@strudel/webaudio';
import { nextBoundary, type Quantize, quantizeStep, readQuantize } from '../shared/quantize';
import { handoverCycle, keepsUp, onFrame, RETRY_MS, renderAheadVerdict, renderStrain, segmentDue, wholeSongLive } from '../shared/renderAhead';
import { type Block, OfflineStream } from './offlineStream';
import { SamplePrefetch } from './samplePrefetch';

/** The fields of upstream's Cyclist (@strudel/core 1.2.6) that place a cycle on the audio clock. */
interface Scheduler {
	started?: boolean;
	cps: number;
	latency: number;
	lastEnd: number;
	num_cycles_at_cps_change: number;
	seconds_at_cps_change: number;
	now(): number;
	pattern?: { queryArc(begin: number, end: number, controls?: unknown): Hap[] };
}

interface Hap {
	whole?: { begin: { valueOf(): number } };
	duration: { valueOf(): number };
	value: Record<string, unknown>;
	hasOnset(): boolean;
}

type Output<H = Hap> = (hap: H, deadline: number, duration: number, cps: number, t: number) => unknown;

export interface RenderAheadDeps {
	scheduler(): Scheduler | undefined;
	/** The page's own context, the one that plays. */
	live(): AudioContext;
	/** A note to superdough, as the Cyclist's output gives it (engineScope's playNote). */
	play: Output;
	code(): string;
	recording(): boolean;
	log(line: string): void;
}

/** Seconds of song one offline context holds; a longer song hands over to real time for a moment and starts a new one. */
const CONTEXT_SECONDS = 180;
/** Seconds of the offline timeline before the first note, so a note at the very start is not in the past. */
const PREROLL = 0.1;
/** Seconds the offline context goes on rendering after its last note: the rooms and delays ring out. */
const TAIL = 4;
/** How often the pump looks whether a segment is due. */
const PUMP_MS = 50;

/** One stretch of rendering, from the cycle `from` on, in one offline context. */
interface Run {
	stream: OfflineStream;
	from: number;
	/** The page's time of offline time 0. */
	zero: number;
	cps: number;
	/** The cycle up to which notes are in. */
	until: number;
	/** No notes after this cycle: the run is handing back to real time. */
	stop: number;
	busy: boolean;
	sources: Set<AudioBufferSourceNode>;
}

export class RenderAhead {
	private quantize: Quantize | undefined;
	private run: Run | undefined;
	private timer: ReturnType<typeof setInterval> | undefined;
	private restoreDeref: (() => void) | undefined;
	/** An offline context is being opened: the pump does not open a second one meanwhile. */
	private starting = false;
	/** `Date.now()` before which no run starts: the renderer did not keep up. */
	private notBefore = 0;
	/** The late blocks the governor was told of. */
	private lateSeen = 0;
	/** For the report: blocks that came after their time, segments rendered, and the switches. */
	readonly stats = { late: 0, blocks: 0, segments: 0, switches: 0, failed: 0, renderMs: [] as number[], errors: [] as string[], lines: [] as string[] };

	/** The samples of what is about to play, loaded before their first hit: this page's, for both ways of playing. */
	readonly prefetch: SamplePrefetch;

	constructor(private readonly deps: RenderAheadDeps) {
		this.prefetch = new SamplePrefetch({ scheduler: deps.scheduler });
	}

	/** The settings: `renderAhead` 'off' or the quantization to render ahead by; `samplePrefetch`. */
	setSettings(settings: { renderAhead?: unknown; samplePrefetch?: unknown }): void {
		this.prefetch.enabled = settings.samplePrefetch === true;
		const value = settings.renderAhead;
		const quantize = value === 'off' ? undefined : readQuantize(value);
		if (quantize === this.quantize) return;
		this.quantize = quantize === 'none' ? undefined : quantize;
		this.deps.log(`render-ahead: ${this.quantize ?? 'off'}`);
	}

	/** The song started or stopped. */
	transport(started: boolean): void {
		this.prefetch.transport(started);
		clearInterval(this.timer);
		this.timer = undefined;
		this.drop();
		if (started && this.quantize) this.timer = setInterval(() => void this.pump(), PUMP_MS);
	}

	/** What the Cyclist plays: only the notes the buffers do not hold. */
	liveOnly<H>(play: Output<H>): Output<H> {
		return (hap, deadline, duration, cps, t) => {
			const run = this.run;
			const begin = (hap as Partial<Hap> | undefined)?.whole?.begin.valueOf() ?? 0;
			if (run && begin >= run.from && begin < run.stop) return undefined;
			return play(hap, deadline, duration, cps, t);
		};
	}

	/** For the sound governor: how short of time the renderer was since the last call (`renderStrain`). */
	strain(): number {
		const late = this.stats.late - this.lateSeen;
		this.lateSeen = this.stats.late;
		const run = this.run;
		if (!run || run.until >= run.stop || !this.quantize) return late;
		const ahead = this.timeOf(run, run.until) - this.deps.live().currentTime;
		return renderStrain(late, ahead, quantizeStep(this.quantize) / run.cps);
	}

	/** An evaluation: the prefetch looks at the new code at once. */
	evaluated(): void {
		this.prefetch.evaluated();
	}

	/** One line for the reports: the mode and what the renderer did, and the prefetch's. */
	describe(): string {
		const ms = this.stats.renderMs;
		const sorted = [...ms].sort((a, b) => a - b);
		const at = (q: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0);
		return `render-ahead ${this.quantize ?? 'off'}: ${this.run ? 'buffers' : 'real time'}, ${this.stats.segments} segments (render ms p50 ${at(0.5)} p95 ${at(0.95)} max ${at(1)}), ${this.stats.blocks} blocks, ${this.stats.late} late, ${this.stats.failed} notes failed, ${this.stats.switches} switches${[...this.stats.lines, ...this.stats.errors].map((line) => ` | ${line}`).join('')} || ${this.prefetch.describe()}`;
	}

	private async pump(): Promise<void> {
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started || !this.quantize) return;
		const run = this.run;
		if (!run) return this.maybeStart(scheduler, this.quantize);
		if (run.busy) return;
		const live = this.deps.live();
		if (run.until >= run.stop) {
			// Handing back: once the tail is rendered and heard, the run is done.
			if (live.currentTime > this.timeOf(run, run.stop) + TAIL) this.drop();
			return;
		}
		const reason = this.liveReason(scheduler, run);
		if (reason) return this.handBack(scheduler, run, reason);
		const step = quantizeStep(this.quantize);
		if (!segmentDue(this.timeOf(run, run.until), live.currentTime, step / run.cps)) return;
		run.busy = true;
		try {
			await this.render(scheduler, run, run.until, run.until + step);
		} catch (error) {
			this.deps.log(`render-ahead: a segment failed: ${String((error as Error)?.message ?? error)}`);
			this.handBack(scheduler, run, 'a segment failed');
		} finally {
			run.busy = false;
		}
	}

	/** Why the song must go back to real time now, or undefined. */
	private liveReason(scheduler: Scheduler, run: Run): string | undefined {
		const verdict = renderAheadVerdict({ enabled: true, quantize: this.quantize ?? 'none', songLive: wholeSongLive(this.deps.code()), recording: this.deps.recording(), lastControlMs: undefined, nowMs: Date.now() });
		if (verdict.mode === 'live') return verdict.reason;
		if (scheduler.cps !== run.cps) return 'the tempo changed';
		const segmentMs = (quantizeStep(this.quantize ?? '1bar') / run.cps) * 1000;
		if (!keepsUp(run.stream.renderMs, segmentMs)) {
			this.notBefore = Date.now() + RETRY_MS;
			return `the renderer does not keep up (${run.stream.renderMs.slice(-2).map(Math.round).join(', ')} ms for ${Math.round(segmentMs)} ms segments), again in ${RETRY_MS / 1000} s`;
		}
		// A seek or a scene launch moves the Cyclist's timeline under the rendered audio.
		if (Math.abs(this.timeOf(run, run.from) - this.liveTimeOf(scheduler, run.from)) > 0.002) return 'the song moved in time';
		if (this.timeOf(run, run.until) - run.zero > run.stream.length - TAIL - 2 * (quantizeStep(this.quantize ?? '1bar') / run.cps)) return 'the offline context is full';
		return undefined;
	}

	private async maybeStart(scheduler: Scheduler, quantize: Quantize): Promise<void> {
		const verdict = renderAheadVerdict({ enabled: true, quantize, songLive: wholeSongLive(this.deps.code()), recording: this.deps.recording(), lastControlMs: undefined, nowMs: Date.now() });
		if (verdict.mode === 'live' || this.starting || Date.now() < this.notBefore) return;
		this.starting = true;
		try {
			const live = this.deps.live();
			const stream = await OfflineStream.open(live, CONTEXT_SECONDS, (block) => this.play(block));
			const cps = scheduler.cps;
			// The first boundary at least a segment ahead of what the Cyclist queried: the first segment is rendered by then.
			const from = nextBoundary(scheduler.now(), scheduler.lastEnd + quantizeStep(quantize) / 2, quantize);
			const run: Run = { stream, from, zero: 0, cps, until: from, stop: Infinity, busy: true, sources: new Set() };
			run.zero = onFrame(this.liveTimeOf(scheduler, from) - PREROLL, live.sampleRate);
			this.installDeref();
			this.run = run;
			try {
				await this.render(scheduler, run, from, from + quantizeStep(quantize));
			} finally {
				run.busy = false;
			}
			this.stats.switches++;
			this.note(`render-ahead: real time -> buffers from bar ${from + 1} (${verdict.reason})`);
		} catch (error) {
			this.deps.log(`render-ahead: could not start: ${String((error as Error)?.message ?? error)}`);
			this.drop();
		} finally {
			this.starting = false;
		}
	}

	/** Puts the notes of cycles `[from, to)` into the offline context and renders up to `to`. */
	private async render(scheduler: Scheduler, run: Run, from: number, to: number): Promise<void> {
		const pattern = scheduler.pattern;
		if (!pattern) return;
		const haps = pattern
			.queryArc(from, to, { _cps: run.cps })
			.filter((hap) => hap.hasOnset())
			.sort((a, b) => (a.whole?.begin.valueOf() ?? 0) - (b.whole?.begin.valueOf() ?? 0));
		await this.prefetch.load(haps.map((hap) => hap.value));
		const live = this.deps.live();
		const liveController = strudelWebaudio.getSuperdoughAudioController();
		strudelWebaudio.setAudioContext(run.stream.context);
		strudelWebaudio.setSuperdoughAudioController(run.stream.controller);
		try {
			for (const hap of haps) {
				const begin = hap.whole?.begin.valueOf() ?? 0;
				const t = (begin - run.from) / run.cps + PREROLL;
				try {
					Promise.resolve(this.deps.play(hap, 0, hap.duration.valueOf() / run.cps, run.cps, t)).catch((error: unknown) => this.failed(error));
				} catch (error) {
					this.failed(error);
				}
			}
			// The rest of each call is microtasks: they run here, before any timer of the page.
			for (let i = 0; i < 64; i++) await null;
		} finally {
			strudelWebaudio.setAudioContext(live);
			strudelWebaudio.setSuperdoughAudioController(liveController);
		}
		run.until = to;
		const begun = performance.now();
		await run.stream.renderTo((to - run.from) / run.cps + PREROLL);
		this.stats.renderMs.push(performance.now() - begun);
		this.stats.segments++;
	}

	/** Back to real time from the end of what is rendered; the offline context renders its tail and is let go. */
	private handBack(scheduler: Scheduler, run: Run, reason: string): void {
		run.stop = handoverCycle(run.until, scheduler.lastEnd);
		run.until = run.stop;
		run.busy = true;
		this.stats.switches++;
		this.note(`render-ahead: buffers -> real time from bar ${run.stop + 1} (${reason})`);
		void run.stream.renderTo((run.stop - run.from) / run.cps + PREROLL + TAIL).finally(() => (run.busy = false));
	}

	/** One rendered block to the page's speakers, at its frame. */
	private play(block: Block): void {
		const run = this.run;
		if (!run) return;
		const live = this.deps.live();
		const buffer = live.createBuffer(2, block.left.length, live.sampleRate);
		buffer.copyToChannel(block.left, 0);
		buffer.copyToChannel(block.right, 1);
		const source = live.createBufferSource();
		source.buffer = buffer;
		const tap = (strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } }).output?.destinationGain;
		source.connect(tap ?? live.destination);
		const when = run.zero + block.frame / live.sampleRate;
		const now = live.currentTime;
		this.stats.blocks++;
		if (when < now) {
			this.stats.late++;
			source.start(now, now - when);
		} else source.start(when);
		run.sources.add(source);
		source.onended = () => run.sources.delete(source);
	}

	/** A switch: to Output, and kept for the report. */
	private note(line: string): void {
		this.deps.log(line);
		if (this.stats.lines.length < 10) this.stats.lines.push(line);
	}

	/** A note of a segment that did not go in: counted, and its first few logged. */
	private failed(error: unknown): void {
		const line = `render-ahead: a note failed: ${String((error as Error)?.message ?? error)}`;
		if (this.stats.failed++ < 5) {
			this.stats.errors.push(line);
			this.deps.log(line);
		}
	}

	/** The page's time of `cycle` in the run: the offline timeline placed on the page's clock. */
	private timeOf(run: Run, cycle: number): number {
		return run.zero + PREROLL + (cycle - run.from) / run.cps;
	}

	/** The page's time the Cyclist gives `cycle` now, as its onTrigger computes it. */
	private liveTimeOf(scheduler: Scheduler, cycle: number): number {
		return (cycle - scheduler.num_cycles_at_cps_change) / scheduler.cps + scheduler.seconds_at_cps_change + scheduler.latency;
	}

	private drop(): void {
		const run = this.run;
		this.run = undefined;
		if (!run) return;
		run.stream.close();
		for (const source of run.sources) source.stop();
		this.restoreDeref?.();
		this.restoreDeref = undefined;
	}

	/**
	 * superdough keeps released filters, compressors and oscillator worklets in pools for reuse, as `WeakRef`s, without
	 * asking which context they belong to: a node of the page's context taken for a note of the offline one throws
	 * "cannot connect to an AudioNode belonging to a different audio context" and the note is lost (the cause of the
	 * missing notes of the chunked offline render in the drawer). While a run exists, a node of another context than the
	 * one superdough holds reads as collected, so the pool makes a new one.
	 */
	private installDeref(): void {
		if (this.restoreDeref) return;
		const deref = WeakRef.prototype.deref;
		WeakRef.prototype.deref = function (this: WeakRef<object>) {
			const value = deref.call(this);
			if (value instanceof AudioNode && value.context !== strudelWebaudio.getAudioContext()) return undefined;
			return value;
		};
		this.restoreDeref = () => (WeakRef.prototype.deref = deref);
	}
}
