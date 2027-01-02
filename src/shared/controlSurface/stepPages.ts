// Which steps the pads show: a grid of steps a cycle, as the buttons beside the pads choose it, and a page that follows what
// plays until a hand picks one.
import type { SurfaceSteps } from './notePads.ts';
import { NEW_STEPS } from './loopPads.ts';

/** Steps of a cycle, one for each button beside a row of pads from the top: 1/32 triplets down to quarters. */
export const STEP_RATES = [48, 32, 24, 16, 12, 8, 6, 4];

/** The length of a step as it is printed beside the pads: `1/16`, or `1/16t` for its triplet. */
export const stepName = (rate: number): string => (rate % 3 ? `1/${rate}` : `1/${(rate * 2) / 3}t`);

/** Steps in a row of pads. Triplets leave the last two dark, so a beat starts in the same column in each row. */
export const inRow = (rate: number, columns: number): number => (rate % 3 === 0 ? Math.min(6, columns) : columns);

/** The step that plays at cycle `position` of the song; -1: none. */
export const playing = ({ hits, rate, from = 0 }: SurfaceSteps, position: number | undefined): number =>
	position === undefined || !hits.length || position < from ? -1 : Math.floor((position - from) * rate) % hits.length;

export class StepPages {
	/** Picked by hand, for the steps it was picked for. */
	private picked?: { of: string; at: number };

	/** The page of `steps` in sight, each `size` steps long. */
	at(of: string, steps: SurfaceSteps, size: number, position: number | undefined): number {
		const last = this.count(steps, size) - 1;
		if (this.picked?.of === of) return Math.min(this.picked.at, last);
		return Math.max(0, Math.floor(playing(steps, position) / size));
	}

	count({ hits }: SurfaceSteps, size: number): number {
		return Math.max(1, Math.ceil((hits.length || NEW_STEPS) / size));
	}

	/** The page a hand picks stays. The same one again follows what plays. */
	pick(of: string, at: number): void {
		this.picked = this.picked?.of === of && this.picked.at === at ? undefined : { of, at };
	}
}
