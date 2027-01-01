// The space left beside the virtual Push: a row per part with its level, and the same rows with the sound of the last seconds.
import { METER_FLOOR } from './meter.ts';

/** A part as a row. `level`: undefined when its gain is nothing a hand can move. */
export interface SidePart {
	name: string;
	color?: string;
	muted?: boolean;
	picked?: boolean;
	level?: { value: number; min: number; max: number; step?: number };
}

/** The peak of each part in dBFS in the order of the parts, and of the whole mix. Null: silence. */
export interface SidePeaks {
	parts: (number | null)[];
	master: number | null;
}

export interface SideLayout {
	/** Where the rows are: left and right of the Push, above and below it, or nowhere. */
	place: 'beside' | 'above' | 'none';
	/** The width of the Push. */
	width: number;
	/** The width of each side, or its height above and below. */
	side: number;
}

/** A side thinner than this shows nothing one can read. */
const LEAST = 90;
/** On a screen with more room the rows stay near the Push. */
const MOST = 340;
/** The Push gives up this much of its size at most to make room for the sides. */
const SHRINK = 0.9;

/** `ratio`: the width of the Push for a height of 1. */
export function sideLayout(width: number, height: number, ratio: number): SideLayout {
	const whole = Math.min(width, height * ratio);
	const place = width > height * ratio ? 'beside' : 'above';
	const sideOf = (push: number) => (place === 'beside' ? width - push : height - push / ratio) / 2;
	const needed = place === 'beside' ? width - 2 * LEAST : (height - 2 * LEAST) * ratio;
	const push = Math.min(whole, needed);
	if (push < whole * SHRINK) return { place: 'none', width: whole, side: 0 };
	return { place, width: push, side: Math.min(MOST, sideOf(push)) };
}

/** A peak in dBFS as the part of a bar that is lit, 0 to 1. */
export const lit = (peak: number | null | undefined): number => (peak === null || peak === undefined ? 0 : Math.max(0, Math.min(1, 1 - peak / METER_FLOOR)));

/** The value after a drag by `part` of the whole bar, on the step of the slider. */
export function dragged({ value, min, max, step }: NonNullable<SidePart['level']>, part: number): number {
	const to = Math.max(min, Math.min(max, value + part * (max - min)));
	return step ? Math.max(min, Math.min(max, min + Math.round((to - min) / step) * step)) : to;
}
