// The numbers of the audio probe (src/webview/audioProbe.ts), kept apart from the page so they can be tested. The
// probe measures what a listener hears, bar by bar: notes that start late or not at all, the audio thread running out
// of time, and the main thread stalls that cause both. A bar is one cycle of the scheduler: one cycle is one bar in
// our songs.
//
// The heard number is the lead of each node start: `when` (the time the node was told to start) minus the audio
// clock at the moment start() is called. Upstream's scheduler asks for each note about 100 to 300 ms ahead, but
// superdough's trigger is async (it awaits the sample buffer), so a main thread stall between the query and the
// start() eats that lead. A start with `when` in the past plays at once, late. superdough itself drops a note that is
// already late before it starts it (it logs "skip hap" or "took too long"): that is the `skipped` count.

import { quantile } from './stutter.ts';

/** A start with less lead than this is at risk: the audio thread may render past `when` before the start reaches it. */
export const LOW_LEAD_S = 0.02;
/** A start further ahead than this is not a note of the scheduler (superdough parks a released node 5 s ahead). */
const FAR_LEAD_S = 1;

export interface BarCounts {
	/** Node starts with a time in the future or the past: the sources of the notes. */
	starts: number;
	/** Starts whose time was already past: heard late. */
	late: number;
	/** The latest of the late starts, s. */
	worstLateS: number;
	/** Starts on time but with less than LOW_LEAD_S of lead. */
	lowLead: number;
	/** Starts without a time (start() or start(0)): a modulator or a noise source that runs from now. Not a note onset. */
	immediate: number;
	/** The lead of each start that had a time, s. */
	leads: number[];
	/** Notes superdough dropped as too late, from its log. */
	skipped: number;
	/** Scheduler slots skipped as too late (src/shared/stutter.ts): 50 ms of every part each. */
	slotsDropped: number;
	/** The highest render load of the audio thread in the bar (1 = all of the time a render quantum has), from renderCapacity. */
	peakLoad: number;
	/** The highest share of render quanta that missed their deadline, from renderCapacity. */
	underrunRatio: number;
	/** Output underruns, from playbackStats. */
	underrunEvents: number;
	/** Their length, s. */
	underrunS: number;
	longTasks: number;
	longTaskMaxMs: number;
}

/** Which sources the page has. A source it lacks reports null, not 0. */
export interface ProbeSources {
	renderCapacity: boolean;
	playbackStats: boolean;
	longTasks: boolean;
	/** Slots are counted only with upstream's Cyclist in reach. */
	scheduler: boolean;
}

export interface ProbeTally {
	sources: ProbeSources;
	bars: Map<number, BarCounts>;
}

export function emptyTally(sources: ProbeSources): ProbeTally {
	return { sources, bars: new Map() };
}

function emptyBar(): BarCounts {
	return { starts: 0, late: 0, worstLateS: 0, lowLead: 0, immediate: 0, leads: [], skipped: 0, slotsDropped: 0, peakLoad: 0, underrunRatio: 0, underrunEvents: 0, underrunS: 0, longTasks: 0, longTaskMaxMs: 0 };
}

function barOf(tally: ProbeTally, bar: number): BarCounts {
	let counts = tally.bars.get(bar);
	if (!counts) {
		counts = emptyBar();
		tally.bars.set(bar, counts);
	}
	return counts;
}

/** One node start in `bar`: `when` as given to start(), `now` the audio clock at the call. */
export function recordStart(tally: ProbeTally, bar: number, when: number | undefined, now: number): void {
	const counts = barOf(tally, bar);
	if (when === undefined || when <= 0) {
		counts.immediate++;
		return;
	}
	const lead = when - now;
	if (lead > FAR_LEAD_S) return;
	counts.starts++;
	counts.leads.push(lead);
	if (lead < 0) {
		counts.late++;
		counts.worstLateS = Math.max(counts.worstLateS, -lead);
	} else if (lead < LOW_LEAD_S) counts.lowLead++;
}

export function recordSkip(tally: ProbeTally, bar: number): void {
	barOf(tally, bar).skipped++;
}

export function recordDropped(tally: ProbeTally, bar: number, slots: number): void {
	if (slots > 0) barOf(tally, bar).slotsDropped += slots;
}

export function recordLoad(tally: ProbeTally, bar: number, peakLoad: number, underrunRatio: number): void {
	const counts = barOf(tally, bar);
	counts.peakLoad = Math.max(counts.peakLoad, peakLoad);
	counts.underrunRatio = Math.max(counts.underrunRatio, underrunRatio);
}

export function recordUnderruns(tally: ProbeTally, bar: number, events: number, seconds: number): void {
	const counts = barOf(tally, bar);
	counts.underrunEvents += Math.max(0, events);
	counts.underrunS += Math.max(0, seconds);
}

export function recordLongTask(tally: ProbeTally, bar: number, ms: number): void {
	const counts = barOf(tally, bar);
	counts.longTasks++;
	counts.longTaskMaxMs = Math.max(counts.longTaskMaxMs, ms);
}

/** Matches the lines superdough logs when it drops a note that is already late. */
export function isSkipMessage(text: string): boolean {
	return /skip hap|took too long|cannot schedule sounds in the past/.test(text);
}

/** The bars a measurement covers, from the cycle the listener hears now: the next whole bar is the warm-up. */
export function barWindow(cycleNow: number, bars: number): { warmUp: number; first: number; last: number } {
	// Just after a start the cycle heard is still below 0: the latency has not passed yet.
	const warmUp = Math.max(0, Math.ceil(cycleNow - 1e-6));
	return { warmUp, first: warmUp + 1, last: warmUp + Math.max(1, Math.floor(bars)) };
}

/** How long a measurement asked before Play waits for the song to start, ms: the first play loads the sample packs. */
export const START_WAIT_MS = 30_000;

/** What the scheduler says on one look of the probe. */
export interface SchedulerLook {
	/** Cyclist's `started`; undefined with no scheduler in reach (the clock then gives the bars). */
	started: boolean | undefined;
	/** Cyclist's `num_ticks_since_cps_change`. */
	ticks: number | undefined;
	/** Whether this measurement saw the song playing at an earlier look. */
	seenStarted: boolean;
	/** Whether the bar window is set already. */
	windowSet: boolean;
	waitedMs: number;
}

/**
 * Whether the probe measures on this look, waits, or ends. A measurement can arrive before the song has started (the
 * command presses Play itself, and the engine page gets both at once): it waits for the start. Cyclist's start() keeps
 * `seconds_at_cps_change` of the previous play until its first tick, so a window set in between counts from the old
 * play, hundreds of bars ahead, and never ends: the window waits for that tick.
 */
export function probeStep(look: SchedulerLook): 'measure' | 'wait' | 'stopped' {
	if (look.started === false) return look.seenStarted || look.waitedMs > START_WAIT_MS ? 'stopped' : 'wait';
	if (look.started && look.ticks === 0 && !look.windowSet) return 'wait';
	return 'measure';
}

/**
 * How long a bar window may run before the probe gives up on it, ms: one and a half times its length at the tempo, and at
 * least 20 s.
 * It ends with a note that says where the clock was, so a measurement always answers, even with a wrong clock.
 */
export function overdueMs(bars: number, cps: number): number {
	return Math.max(20_000, ((bars + 1) / Math.max(cps, 0.05)) * 1500);
}

/** The part of upstream's Cyclist that maps audio time to cycles. */
export interface CycleClock {
	cps: number;
	latency: number;
	num_cycles_at_cps_change: number;
	seconds_at_cps_change: number;
}

/** The cycle that sounds at audio time `time`: Cyclist's own targetTime formula, solved for the cycle. */
export function cycleAt(clock: CycleClock, time: number): number {
	return (time - clock.latency - clock.seconds_at_cps_change) * clock.cps + clock.num_cycles_at_cps_change;
}

/** One row of the report. Null where the page lacks the source. */
export interface BarRow {
	/** The song's bar, counted from 1. */
	bar: number;
	starts: number;
	late: number;
	worstLateMs: number;
	lowLead: number;
	minLeadMs: number | null;
	skipped: number;
	slotsDropped: number | null;
	peakLoad: number | null;
	underrunRatio: number | null;
	underrunEvents: number | null;
	longTaskMaxMs: number | null;
	glitch: boolean;
}

export interface AudioSummary {
	bars: number;
	glitchBars: number;
	/** The bars (counted from 1) that glitched. */
	glitched: number[];
	starts: number;
	late: number;
	worstLateMs: number;
	lowLead: number;
	immediate: number;
	skipped: number;
	slotsDropped: number | null;
	/** The lead 95 % of the starts had at least (the 5th percentile), the median, and the smallest. ms. */
	leadMs: { p5: number | null; p50: number | null; min: number | null };
	peakLoad: number | null;
	underrunRatio: number | null;
	underrunEvents: number | null;
	underrunMs: number | null;
	longTasks: number | null;
	longTaskMaxMs: number | null;
}

const ms = (seconds: number) => Math.round(seconds * 10000) / 10;
const pct = (load: number) => Math.round(load * 1000) / 1000;

/** A bar glitched when a note started late or was dropped, or the output ran dry. */
function glitched(counts: BarCounts, sources: ProbeSources): boolean {
	const underrun = (sources.playbackStats && counts.underrunEvents > 0) || (sources.renderCapacity && counts.underrunRatio > 0);
	return counts.late > 0 || counts.skipped > 0 || counts.slotsDropped > 0 || underrun;
}

function rowOf(bar: number, counts: BarCounts, sources: ProbeSources): BarRow {
	return {
		bar: bar + 1,
		starts: counts.starts,
		late: counts.late,
		worstLateMs: ms(counts.worstLateS),
		lowLead: counts.lowLead,
		minLeadMs: counts.leads.length ? ms(Math.min(...counts.leads)) : null,
		skipped: counts.skipped,
		slotsDropped: sources.scheduler ? counts.slotsDropped : null,
		peakLoad: sources.renderCapacity ? pct(counts.peakLoad) : null,
		underrunRatio: sources.renderCapacity ? pct(counts.underrunRatio) : null,
		underrunEvents: sources.playbackStats ? counts.underrunEvents : null,
		longTaskMaxMs: sources.longTasks ? Math.round(counts.longTaskMaxMs) : null,
		glitch: glitched(counts, sources),
	};
}

/** The rows and the summary of bars `first` to `last` (cycles, inclusive). A bar without any record counts as quiet. */
export function summarizeAudio(tally: ProbeTally, first: number, last: number): { summary: AudioSummary; rows: BarRow[] } {
	const { sources } = tally;
	const measured: BarCounts[] = [];
	const rows: BarRow[] = [];
	for (let bar = first; bar <= last; bar++) {
		const counts = tally.bars.get(bar) ?? emptyBar();
		measured.push(counts);
		rows.push(rowOf(bar, counts, sources));
	}
	const sum = (pick: (counts: BarCounts) => number) => measured.reduce((total, counts) => total + pick(counts), 0);
	const max = (pick: (counts: BarCounts) => number) => measured.reduce((top, counts) => Math.max(top, pick(counts)), 0);
	const leads = measured.flatMap((counts) => counts.leads);
	const lead = (value: number | null) => (value === null ? null : ms(value));
	const glitchedRows = rows.filter((row) => row.glitch);
	return {
		rows,
		summary: {
			bars: rows.length,
			glitchBars: glitchedRows.length,
			glitched: glitchedRows.map((row) => row.bar),
			starts: sum((c) => c.starts),
			late: sum((c) => c.late),
			worstLateMs: ms(max((c) => c.worstLateS)),
			lowLead: sum((c) => c.lowLead),
			immediate: sum((c) => c.immediate),
			skipped: sum((c) => c.skipped),
			slotsDropped: sources.scheduler ? sum((c) => c.slotsDropped) : null,
			leadMs: { p5: lead(quantile(leads, 0.05)), p50: lead(quantile(leads, 0.5)), min: leads.length ? ms(Math.min(...leads)) : null },
			peakLoad: sources.renderCapacity ? pct(max((c) => c.peakLoad)) : null,
			underrunRatio: sources.renderCapacity ? pct(max((c) => c.underrunRatio)) : null,
			underrunEvents: sources.playbackStats ? sum((c) => c.underrunEvents) : null,
			underrunMs: sources.playbackStats ? ms(sum((c) => c.underrunS)) : null,
			longTasks: sources.longTasks ? sum((c) => c.longTasks) : null,
			longTaskMaxMs: sources.longTasks ? Math.round(max((c) => c.longTaskMaxMs)) : null,
		},
	};
}
