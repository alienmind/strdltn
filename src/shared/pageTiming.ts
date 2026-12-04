// The timing of the engine page's scheduler (src/engine/pageClock.ts): its lead over the audio clock. Set by the page's
// address for a measurement (`?lead=0.2`), else the default.

export interface PageClockOptions {
	/** Seconds the scheduler's clock runs ahead of the audio clock. */
	lead: number;
}

/**
 * Measured on 2 E-cores, 64 bars of demo-vanilla (doc/PERFORMANCE.md): with a lead of 0.1 s the page dropped 0-16 slots
 * and skipped 0-4 notes, where it dropped 22-74 and skipped 2-27 without; the webview with the audio helper dropped 18.
 * It is also how much later an edit is heard.
 */
export const DEFAULT_TIMING: PageClockOptions = { lead: 0.1 };

/** The timing from the page's address, within sense: a lead from 0 to 1 s. */
export function timingFrom(params: URLSearchParams): PageClockOptions {
	const value = Number(params.get('lead'));
	return { lead: params.has('lead') && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULT_TIMING.lead };
}
