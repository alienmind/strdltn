// The numbers of the stutter probe (src/webview/stutterProbe.ts), kept apart from the page so they can be tested.
//
// Upstream's scheduler (Cyclist with zyklus in @strudel/core) wakes up every 100 ms and walks 50 ms slots until it
// is 200 ms ahead of the audio clock. Each slot sets `lastTick` to its phase and then reads `pattern`, unless the
// slot is already in the past: then it logs "skip query: too late" and returns before the read. So a gap between two
// phases that read the pattern is the slots dropped in between.

/** Slots closer than this in wall time belong to one wake-up of the scheduler. */
export const SAME_TICK_MS = 30;
/** The wake-up period upstream asks for. Lateness is measured against it. */
export const TICK_PERIOD_MS = 100;
/** A jump of phase over this (seconds) is a stop and a new start, not a gap. */
const RESTART_GAP_S = 2;

export interface StutterState {
	slots: number;
	dropped: number;
	ticks: number;
	lastPhase: number | undefined;
	lastSlotAt: number | undefined;
	lastTickAt: number | undefined;
	/** Wall time between wake-ups, ms. */
	intervals: number[];
	/** The smallest lead of each wake-up, s: when its first note is due minus the audio clock when it was queried. */
	margins: number[];
	tickMargin: number | undefined;
}

export function emptyStutter(): StutterState {
	return { slots: 0, dropped: 0, ticks: 0, lastPhase: undefined, lastSlotAt: undefined, lastTickAt: undefined, intervals: [], margins: [], tickMargin: undefined };
}

/** The slots dropped between two slots that read the pattern at `last` and `phase`; none across a stop and a new start. */
export function droppedBetween(last: number | undefined, phase: number, duration: number): number {
	if (last === undefined || phase <= last || phase - last >= RESTART_GAP_S || !(duration > 0)) return 0;
	return Math.max(0, Math.round((phase - last) / duration) - 1);
}

/**
 * Records one slot that read the pattern. `phase` is the slot's time on the audio clock, `duration` the slot length,
 * `margin` its lead in seconds, `now` the wall time in ms.
 */
export function recordSlot(state: StutterState, phase: number, duration: number, margin: number, now: number): void {
	state.dropped += droppedBetween(state.lastPhase, phase, duration);
	state.lastPhase = phase;
	state.slots++;
	if (state.lastSlotAt === undefined || now - state.lastSlotAt > SAME_TICK_MS) {
		if (state.lastTickAt !== undefined) state.intervals.push(now - state.lastTickAt);
		if (state.tickMargin !== undefined) state.margins.push(state.tickMargin);
		state.lastTickAt = now;
		state.ticks++;
		state.tickMargin = margin;
	} else {
		state.tickMargin = Math.min(state.tickMargin ?? margin, margin);
	}
	state.lastSlotAt = now;
}

/** The value at fraction `p` of the sorted list, or null for an empty one. */
export function quantile(values: readonly number[], p: number): number | null {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? null;
}

export interface StutterSummary {
	slots: number;
	ticks: number;
	/** Slots the scheduler skipped as too late: 50 ms of every part each. */
	dropped: number;
	tickLateMs: { p50: number | null; p95: number | null; max: number | null; over100: number };
	marginMs: { min: number | null; p50: number | null };
}

const round1 = (value: number | null): number | null => (value === null ? null : Math.round(value * 10) / 10);

export function summarizeStutter(state: StutterState): StutterSummary {
	const late = state.intervals.map((interval) => interval - TICK_PERIOD_MS);
	const margins = state.margins.map((margin) => margin * 1000);
	return {
		slots: state.slots,
		ticks: state.ticks,
		dropped: state.dropped,
		tickLateMs: {
			p50: round1(quantile(late, 0.5)),
			p95: round1(quantile(late, 0.95)),
			max: late.length ? Math.round(Math.max(...late)) : null,
			over100: late.filter((value) => value > 100).length,
		},
		marginMs: { min: margins.length ? Math.round(Math.min(...margins)) : null, p50: round1(quantile(margins, 0.5)) },
	};
}
