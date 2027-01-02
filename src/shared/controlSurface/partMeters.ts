// The level of each part for the lines under their names on the screen of a Push. The peaks come from the engine, and fall
// as the meters of the Faders do.
import { emptyMeter, feedMeter, type MeterState } from '../meter.ts';
import { lit } from '../surfaceWaves.ts';

const SILENCE = [null, null] as const;

export class PartMeters {
	/** By the column of the part. */
	private readonly states = new Map<number, MeterState>();

	/** The peak of each part in dBFS; undefined: not metered. */
	feed(peaks: readonly (number | null | undefined)[], now: number): void {
		peaks.forEach((peak, column) => {
			if (peak === undefined) return void this.states.delete(column);
			const state = this.states.get(column) ?? emptyMeter();
			this.states.set(column, state);
			feedMeter(state, [peak, peak], now);
		});
	}

	/** Shares of the height, 0 to 1, in hundredths: a picture is sent only when one of them changed. */
	levels(columns: readonly number[], now: number): number[] {
		return columns.map((column) => {
			const state = this.states.get(column);
			if (!state) return 0;
			// The engine is quiet once the song stops: the line has to fall by itself.
			feedMeter(state, SILENCE, now);
			return Math.round(lit(state.left) * 100) / 100;
		});
	}
}
