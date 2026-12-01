// Macro knobs and slider snapshots of the Faders view (UX-9): the model the page draws, and the arithmetic of
// morph. A macro turns several sliders of the song at once, each over a range of its own (min above max turns it the
// other way). A snapshot keeps the value of every slider; recall jumps there, morph goes part of the way. Both are
// kept in the song (macroCode.ts). Sliders are named as automation lanes are (`sliderKeys`): the constant, else
// `part.call`, never a place in the text, so a mapping survives edits. See "Macros and snapshots" under "Mixer" in
// doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to macros.test.ts first.

export const MACRO_COUNT = 8;
export const SNAPSHOT_COUNT = 8;

export interface MacroMapping {
	/** The slider, by its name (`sliderKeys`). */
	key: string;
	/** The slider's value at the macro's 0 and at its 1. */
	min: number;
	max: number;
}

export interface Macro {
	name: string;
	/** Where the knob is, 0 to 1. */
	value: number;
	mappings: MacroMapping[];
}

export interface Snapshot {
	/** Every slider of the song by its name. */
	values: Record<string, number>;
}

export interface SongPerformance {
	/** Always MACRO_COUNT. */
	macros: Macro[];
	/** Always SNAPSHOT_COUNT; null is an empty slot. */
	snapshots: (Snapshot | null)[];
}

/** What a slider is for these rules: its name and its range. */
export interface SliderRange {
	key: string;
	min: number;
	max: number;
	step?: number;
}

const defaultName = (i: number) => `Macro ${i + 1}`;

export function emptyPerformance(): SongPerformance {
	return {
		macros: Array.from({ length: MACRO_COUNT }, (_, i) => ({ name: defaultName(i), value: 0, mappings: [] })),
		snapshots: Array.from({ length: SNAPSHOT_COUNT }, () => null),
	};
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const round = (n: number, decimals: number) => Number(n.toFixed(decimals));

/** The decimals a slider's number is written with: its step, or a thousandth of its range, as the Faders view writes. */
function decimalsOf(slider: { min: number; max: number; step?: number }): number {
	const step = slider.step ?? (slider.max - slider.min) / 1000;
	return step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)))) : 3;
}

/** A value held to the slider's range and written as the Faders view writes it: `0.607`, not `0.6070000000000001`. */
export function sliderText(value: number, slider: { min: number; max: number; step?: number }): string {
	const lo = Math.min(slider.min, slider.max);
	const hi = Math.max(slider.min, slider.max);
	return String(round(Math.max(lo, Math.min(hi, value)), decimalsOf(slider)));
}

/**
 * Morph from `base` toward a snapshot: each slider in both goes `amount` (0 to 1) of the
 * way. A slider the snapshot does not hold stays where it is.
 */
export function morphValues(base: Record<string, number>, target: Snapshot, amount: number): Record<string, number> {
	const t = clamp01(amount);
	const out: Record<string, number> = {};
	for (const [key, from] of Object.entries(base)) {
		const to = target.values[key];
		if (finite(to)) out[key] = t === 1 ? to : from + (to - from) * t;
	}
	return out;
}

/**
 * Whether the sliders are still where the last morph put them. When something else moved
 * one (a fader, a knob, automation), the next morph starts from where they are now, else
 * from where the morph started, so the control stays linear while it is dragged.
 */
export function sameValues(a: Record<string, number>, b: Record<string, number>, tolerance = 1e-6): boolean {
	const keys = Object.keys(b);
	return keys.every((key) => {
		const value = a[key];
		return finite(value) && Math.abs(value - (b[key] ?? NaN)) <= tolerance;
	});
}
