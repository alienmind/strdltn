// How often the stage of the engine page may draw while a song plays. The sound comes first: when the audio output
// reports underruns, the painters and Hydra draw at the next lower rate of FRAME_RATES, and after a calm spell they
// step back up, one rate at a time. Drawing does not take the audio thread's own time, but it keeps the other cores
// busy, and on a machine with little headroom (two efficiency cores) that is what tips the audio over.
import { FRAME_RATES, frameRateOf } from './drawFrame.ts';

/** How long the audio has to stay clean before the stage draws faster again, ms. */
export const STAGE_RECOVER_MS = 20_000;

export interface StageBudget {
	/** The frame rate the stage draws at now, one of FRAME_RATES. */
	fps: number;
	/** The rate it draws at when the sound has room, and never goes above. */
	ceiling: number;
	/** When the rate last changed or the audio last underran, ms. */
	since: number;
	/** How many times the rate went down, for the engine's state. */
	lowered: number;
}

/** A stage that draws at `ceiling` (one of FRAME_RATES, else every frame) until the sound runs short. */
export function freshStageBudget(now: number, ceiling: unknown = FRAME_RATES[0]): StageBudget {
	const fps = frameRateOf(ceiling);
	return { fps, ceiling: fps, since: now, lowered: 0 };
}

/** The budget after a look at the audio at `now`, with `underruns` new underrun events since the last look. */
export function nextStageBudget(budget: StageBudget, underruns: number, now: number): StageBudget {
	const index = FRAME_RATES.indexOf(budget.fps as (typeof FRAME_RATES)[number]);
	const rate = (at: number) => FRAME_RATES[Math.max(0, Math.min(at, FRAME_RATES.length - 1))] ?? FRAME_RATES[0];
	if (underruns > 0) {
		const lower = rate(index + 1);
		return { ...budget, fps: lower, since: now, lowered: budget.lowered + (lower === budget.fps ? 0 : 1) };
	}
	const higher = rate(index - 1);
	if (higher > budget.fps && higher <= budget.ceiling && now - budget.since >= STAGE_RECOVER_MS) return { ...budget, fps: higher, since: now };
	return budget;
}
