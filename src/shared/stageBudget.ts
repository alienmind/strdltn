// How much the visuals that follow the sound may cost while a song plays: the painters, the inline widgets
// (`._scope()`, `._pianoroll()`...), Hydra, and the meters and spectra the engine reads for the Faders and the Rack. The
// sound comes first: when the audio output reports underruns, they step down to the next lower rate of BUDGET_RATES,
// and after a calm spell they step back up, one rate at a time. Drawing does not take the audio thread's own time, but
// it keeps the other cores busy, and on a machine with little headroom (two efficiency cores, or a slow PC where the
// audio thread is not raised) that is what tips the audio over.
import { FRAME_RATES, frameRateOf } from './drawFrame.ts';

/** How long the audio has to stay clean before the visuals draw faster again, ms. */
export const STAGE_RECOVER_MS = 20_000;

/** The rates the budget steps through: the settings' FRAME_RATES and one more step below them, a picture every 200 ms. */
export const BUDGET_RATES = [...FRAME_RATES, 5] as const;

export interface StageBudget {
	/** The frame rate the visuals draw at now, one of BUDGET_RATES. */
	fps: number;
	/** The rate they draw at when the sound has room, and never go above. */
	ceiling: number;
	/** When the rate last changed or the audio last underran, ms. */
	since: number;
	/** How many times the rate went down, for the engine's state. */
	lowered: number;
}

/** Visuals that draw at `ceiling` (one of FRAME_RATES, else every frame) until the sound runs short. */
export function freshStageBudget(now: number, ceiling: unknown = FRAME_RATES[0]): StageBudget {
	const fps = frameRateOf(ceiling);
	return { fps, ceiling: fps, since: now, lowered: 0 };
}

/** The budget after a look at the audio at `now`, with `underruns` new underrun events since the last look. */
export function nextStageBudget(budget: StageBudget, underruns: number, now: number): StageBudget {
	const index = BUDGET_RATES.indexOf(budget.fps as (typeof BUDGET_RATES)[number]);
	const rate = (at: number) => BUDGET_RATES[Math.max(0, Math.min(at, BUDGET_RATES.length - 1))] ?? BUDGET_RATES[0];
	if (underruns > 0) {
		const lower = rate(index + 1);
		return { ...budget, fps: lower, since: now, lowered: budget.lowered + (lower === budget.fps ? 0 : 1) };
	}
	const higher = rate(index - 1);
	if (higher > budget.fps && higher <= budget.ceiling && now - budget.since >= STAGE_RECOVER_MS) return { ...budget, fps: higher, since: now };
	return budget;
}

/** The budget under a new ceiling (the setting changed): it starts over at that ceiling. */
export function withCeiling(budget: StageBudget, ceiling: unknown, now: number): StageBudget {
	return { ...freshStageBudget(now, ceiling), lowered: budget.lowered };
}

/**
 * How many times longer the meters and spectra wait between their frames: as many times as the visuals draw slower than
 * their ceiling, so the Faders and the Rack step down with the painters.
 */
export function budgetSlowdown(budget: StageBudget): number {
	return Math.max(1, budget.ceiling / budget.fps);
}

/** The line for the Output channel when the budget went from `before` to `after`; none for the steps in between. */
export function budgetNote(before: StageBudget, after: StageBudget): string | undefined {
	if (after.fps < before.fps && before.fps === before.ceiling)
		return `the sound ran short (output underruns, or slots the scheduler dropped): the visuals that follow the sound (scopes, piano rolls, Hydra, the Faders' meters, the Rack) draw at ${after.fps} frames a second, and less while it goes on, until the sound has room again`;
	if (after.fps > before.fps && after.fps === after.ceiling) return `no underrun for ${STAGE_RECOVER_MS / 1000} s: the visuals that follow the sound are back at ${after.fps} frames a second`;
	return undefined;
}
