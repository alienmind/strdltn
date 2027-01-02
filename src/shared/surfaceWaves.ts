// The sound of the last seconds of every part, in rows beside a virtual Push.
import { METER_FLOOR } from './meter.ts';

/** A part as a row. */
export interface WavePart {
	name: string;
	color?: string;
	muted?: boolean;
	picked?: boolean;
}

/** The peak of each part in dBFS in the order of the parts, and of the whole mix. Null: silence. */
export interface WavePeaks {
	parts: (number | null)[];
	master: number | null;
}

/** A peak in dBFS as a share of the height, 0 to 1. */
export const lit = (peak: number | null | undefined): number => (peak === null || peak === undefined ? 0 : Math.max(0, Math.min(1, 1 - peak / METER_FLOOR)));

/** Where the peaks are, as shares of the width: time goes to the right, as in any picture of a sound, and the newest is at the right edge. */
export const places = (count: number, kept: number): number[] => Array.from({ length: count }, (_, i) => (kept - count + i) / kept);
