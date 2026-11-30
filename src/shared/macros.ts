// Macro knobs and slider snapshots of the Faders view (UX-9). See "Macros and snapshots"
// under "Mixer" in doc/ARCHITECTURE.md.
//
// A macro turns several sliders of the song at once, each over a range of its own (min
// above max turns it the other way). A snapshot keeps the value of every slider; recall
// jumps there, morph goes part of the way. Both are kept per song in `strdltn.index.json`
// beside the Browser's colors and tags; the numbers that play stay in the code's
// `slider(...)` calls. Sliders are named as automation lanes are (`sliderKeys`): the
// constant, else `part.call`, never a place in the text, so a mapping survives edits.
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

/** Reads a song's entry leniently: a hand-edited entry with a missing part still works. */
export function readPerformance(json: unknown): SongPerformance {
	const out = emptyPerformance();
	if (!json || typeof json !== 'object') return out;
	const data = json as { macros?: unknown; snapshots?: unknown };
	if (Array.isArray(data.macros)) {
		data.macros.slice(0, MACRO_COUNT).forEach((raw, i) => {
			if (!raw || typeof raw !== 'object') return;
			const m = raw as Partial<Macro>;
			out.macros[i] = {
				name: typeof m.name === 'string' && m.name ? m.name : defaultName(i),
				value: finite(m.value) ? clamp01(m.value) : 0,
				mappings: Array.isArray(m.mappings) ? m.mappings.filter((p): p is MacroMapping => !!p && typeof p.key === 'string' && finite(p.min) && finite(p.max)).map(({ key, min, max }) => ({ key, min, max })) : [],
			};
		});
	}
	if (Array.isArray(data.snapshots)) {
		data.snapshots.slice(0, SNAPSHOT_COUNT).forEach((raw, i) => {
			const values = (raw as Snapshot | null)?.values;
			if (!values || typeof values !== 'object') return;
			const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => finite(v)));
			if (Object.keys(clean).length) out.snapshots[i] = { values: clean };
		});
	}
	return out;
}

/**
 * The entry as it is written: macros with nothing on them and empty slots at the end are
 * left out, and undefined for a song with nothing, so the file stays small and diffs well.
 */
export function writePerformance(performance: SongPerformance): { macros?: Macro[]; snapshots?: (Snapshot | null)[] } | undefined {
	const used = (m: Macro, i: number) => m.mappings.length > 0 || m.name !== defaultName(i);
	let lastMacro = -1;
	performance.macros.forEach((m, i) => used(m, i) && (lastMacro = i));
	let lastSlot = -1;
	performance.snapshots.forEach((s, i) => s && (lastSlot = i));
	if (lastMacro < 0 && lastSlot < 0) return undefined;
	const sorted = (values: Record<string, number>) => Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
	return {
		...(lastMacro >= 0 ? { macros: performance.macros.slice(0, lastMacro + 1).map(({ name, value, mappings }) => ({ name, value: round(value, 4), mappings })) } : {}),
		...(lastSlot >= 0 ? { snapshots: performance.snapshots.slice(0, lastSlot + 1).map((s) => (s ? { values: sorted(s.values) } : null)) } : {}),
	};
}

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

/** Where one mapping puts its slider for a macro at `amount` (0 to 1). */
export function mappedValue(mapping: MacroMapping, amount: number): number {
	return mapping.min + (mapping.max - mapping.min) * clamp01(amount);
}

/** The moves a macro at `amount` makes: one per mapping whose slider the song still has. */
export function macroMoves(macro: Macro, amount: number, sliders: SliderRange[]): { key: string; value: string }[] {
	const moves: { key: string; value: string }[] = [];
	for (const mapping of macro.mappings) {
		const slider = sliders.find((s) => s.key === mapping.key);
		if (slider) moves.push({ key: mapping.key, value: sliderText(mappedValue(mapping, amount), slider) });
	}
	return moves;
}

/**
 * A slider added to a macro in Map mode, over its whole range; clicked again, it leaves.
 * Returns a new macro.
 */
export function toggleMapping(macro: Macro, slider: SliderRange): Macro {
	if (macro.mappings.some((m) => m.key === slider.key)) return { ...macro, mappings: macro.mappings.filter((m) => m.key !== slider.key) };
	return { ...macro, mappings: [...macro.mappings, { key: slider.key, min: slider.min, max: slider.max }] };
}

/** A new range for one mapping, or the mapping out (`remove`). */
export function editMapping(macro: Macro, key: string, change: { min?: number; max?: number; remove?: boolean }): Macro {
	if (change.remove) return { ...macro, mappings: macro.mappings.filter((m) => m.key !== key) };
	return {
		...macro,
		mappings: macro.mappings.map((m) => (m.key === key ? { key, min: finite(change.min) ? change.min : m.min, max: finite(change.max) ? change.max : m.max } : m)),
	};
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
	return keys.every((key) => finite(a[key]) && Math.abs(a[key] - b[key]) <= tolerance);
}
