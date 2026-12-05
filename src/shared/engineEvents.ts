// What an engine tells the pages that draw its song without playing it. A drawing page evaluates the same code itself
// (its own pattern gives the highlight, the painters and the inline widgets) and needs only to know where the engine
// is in time: one clock a few times a second, not every event. Highlight events at 60 a second through the host were
// estimated at about 30 points of a core per page (doc/PERFORMANCE.md, "Ideas of the maintainer" 6).

/** The engine's cycle at the wall time `at` (milliseconds of `Date.now()`, the same clock in every process), and its speed. */
export interface EngineClock {
	cycle: number;
	cps: number;
	at: number;
	/** The cycle a change that waits for the song's launch quantization lands on (src/shared/quantize.ts). */
	lands?: number;
}

export type EngineEvent =
	/** Where the engine is in time. Sent while it plays, at least every 400 ms and on every change of the transport. */
	| { type: 'engineClock'; clock: EngineClock }
	/** The engine started or stopped the song. A drawing page starts or stops drawing with it. */
	| { type: 'engineTransport'; started: boolean };

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A clock from a message, or undefined when the value is not one. */
export function readEngineClock(value: unknown): EngineClock | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const { cycle, cps, at, lands } = value as Record<string, unknown>;
	if (!finite(cycle) || !finite(cps) || !finite(at) || cps <= 0) return undefined;
	return finite(lands) ? { cycle, cps, at, lands } : { cycle, cps, at };
}

/** An engine event from a message, or undefined when the value is not one. */
export function readEngineEvent(value: unknown): EngineEvent | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const message = value as Record<string, unknown>;
	if (message.type === 'engineTransport' && typeof message.started === 'boolean') return { type: 'engineTransport', started: message.started };
	if (message.type !== 'engineClock') return undefined;
	const clock = readEngineClock(message.clock);
	return clock && { type: 'engineClock', clock };
}

/** The engine's cycle at the wall time `nowMs`, from its last clock. */
export function cycleAt(clock: EngineClock, nowMs: number): number {
	return clock.cycle + ((nowMs - clock.at) / 1000) * clock.cps;
}
