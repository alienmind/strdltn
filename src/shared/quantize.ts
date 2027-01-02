// The global launch quantization, as Live's Transport bar has it: the grid on which a launch (a scene, a clip, a jump
// to a section) and an evaluation of the song take effect. Its meaning here: the song is not expected to change until
// the next boundary.
//
// The song says it in a header comment, `// @quantize 1bar` (songHeader.ts): it has no Strudel form. A song without it
// plays at 1 Bar. The launches (src/webview/clipLauncher.ts, sectionLaunch.ts) and the evaluations (evalSwitch.ts)
// land on its grid, in both engines (src/webview/launches.ts). One bar is one cycle (four beats), as Music Controls
// count. The grid starts at cycle 0, as Live's starts at bar 1. A triplet value is two thirds of its straight one: 1/4T
// is a sixth of a bar. `none` is immediate: the first cycle the scheduler has not queried yet.
import { headerEdits, type TextEdit } from './songHeader.ts';

/** Live's values, in the order of its menu, spelled as the song's comment writes them. */
export const QUANTIZE_VALUES = ['none', '8bars', '4bars', '2bars', '1bar', '1/2', '1/2T', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/16T', '1/32'] as const;
export type Quantize = (typeof QUANTIZE_VALUES)[number];

/** Live's default. */
export const DEFAULT_QUANTIZE: Quantize = '1bar';

const BARS: Partial<Record<Quantize, number>> = { '8bars': 8, '4bars': 4, '2bars': 2, '1bar': 1 };

/** The value's step in cycles as a fraction `[num, den]`; `[0, 1]` for `none`. A boundary is `index * num / den`, exact on the bar lines. */
export function quantizeRatio(value: Quantize): [number, number] {
	if (value === 'none') return [0, 1];
	const bars = BARS[value];
	if (bars !== undefined) return [bars, 1];
	const triplet = value.endsWith('T');
	const division = Number(value.slice(2, triplet ? -1 : undefined));
	return triplet ? [2, 3 * division] : [1, division];
}

/** The value's step in cycles; 0 for `none`. */
export function quantizeStep(value: Quantize): number {
	const [num, den] = quantizeRatio(value);
	return num / den;
}

/** The boundary of the grid at or after `index` steps: `index * num / den`, divided last so a bar line is a whole number. */
export function boundaryAt(index: number, value: Quantize): number {
	const [num, den] = quantizeRatio(value);
	return (index * num) / den;
}

/** Live's name of a value, for the menu. */
export function quantizeLabel(value: Quantize): string {
	if (value === 'none') return 'None';
	const bars = BARS[value];
	if (bars !== undefined) return bars === 1 ? '1 Bar' : `${bars} Bars`;
	return value;
}

/** A value from text (the comment, a message): case, spaces and `bar`/`bars` are forgiven. Undefined when it is none of them. */
export function readQuantize(text: unknown): Quantize | undefined {
	if (typeof text !== 'string') return undefined;
	const flat = text.replace(/\s+/g, '').toLowerCase();
	const bars = /^(\d+)bars?$/.exec(flat);
	const spelled = bars ? (bars[1] === '1' ? '1bar' : `${bars[1]}bars`) : flat.replace(/t$/, 'T');
	return (QUANTIZE_VALUES as readonly string[]).includes(spelled) ? (spelled as Quantize) : undefined;
}

/**
 * The cycle a quantized change lands on: the first boundary of the grid after `now` (what is heard) that is also after
 * `committed`, the end of what is already on its way to the speakers (the scheduler's `lastEnd`). `none`: `committed` itself, the change is immediate.
 */
export function nextBoundary(now: number, committed: number, value: Quantize): number {
	const step = quantizeStep(value);
	if (step === 0) return Math.max(now, committed);
	let index = Math.floor(now / step + 1e-9) + 1;
	while (boundaryAt(index, value) <= committed + 1e-9) index++;
	return boundaryAt(index, value);
}

/** The time left until a change lands, as Live's countdown shows it: `1.3` is one bar and three beats. */
export function countdownLabel(left: number): string {
	const safe = Math.max(0, left);
	return `${Math.floor(safe)}.${Math.min(3, Math.floor((safe % 1) * 4))}`;
}

/** `// @quantize 1/4`, the header line that sets the song's launch quantization; its first group is the value as written. */
export const QUANTIZE_HEADER = /^[ \t]*\/\/[ \t]*@quantize[ \t]+(\S(?:[^\n]*\S)?)[ \t]*$/m;

/** The song's launch quantization: its header, else Live's default. A value that is none of Live's counts as no header. */
export function songQuantize(code: string): Quantize {
	return readQuantize(QUANTIZE_HEADER.exec(code)?.[1]) ?? DEFAULT_QUANTIZE;
}

/** The edit that writes `value` into the song's header, or adds the header after the leading comments. */
export function quantizeEdits(code: string, value: Quantize): TextEdit[] {
	return headerEdits(code, QUANTIZE_HEADER, value, `// @quantize ${value}`);
}

/** Two cycles this close are one: far less than a tick, far more than the rounding of a long song. */
const SAME_CYCLE = 1e-9;

/**
 * How a query of the scheduler is answered while an evaluation waits for `at`: the part before `at` from the pattern
 * that plays, the part from `at` on from the new one. A span on one side of `at` is all of one. The ends of the ticks are
 * sums of floats: one that is meant to end at `at` can end a hair behind it. What starts at `at` belongs to the next tick
 * alone then, or it plays twice: upstream rounds both ends to fractions, and both ticks have it.
 */
export function switchSpans(begin: number, end: number, at: number): { old?: [number, number]; next?: [number, number] } {
	if (begin >= at - SAME_CYCLE) return { next: [Math.abs(begin - at) < SAME_CYCLE ? at : begin, end] };
	if (end <= at + SAME_CYCLE) return { old: [begin, Math.min(end, at)] };
	return { old: [begin, at], next: [at, end] };
}

/**
 * Whether the scheduler's query that begins at `begin` does not go on from the one before it, which ended at `last`:
 * the song moved (a seek, a scene launch, a stop and a new start), so the time an old pattern was kept for is gone.
 */
export function songMoved(begin: number, last: number): boolean {
	return Math.abs(begin - last) > 1e-6;
}

/** The first of the cycles a change waits for that is still ahead of `now`: what a countdown counts to. */
export function firstPending(now: number, ats: readonly (number | undefined)[]): number | undefined {
	let first: number | undefined;
	for (const at of ats) if (at !== undefined && at > now && (first === undefined || at < first)) first = at;
	return first;
}

/** When an evaluation of a playing song takes effect: on the next boundary of the quantization, or at once. */
export type EvalTiming = 'boundary' | 'now';

/**
 * Who asked for an evaluation: `code` is the user's own (Ctrl+Enter, Play, an edit typed in either editor), `view` an
 * edit a view wrote (Mute, Solo, a hot-swap, a Rack, Drum Rack or clip editor edit, a macro, a snapshot, automation).
 */
export type EvalOrigin = 'code' | 'view';

/** As Live: the code the user evaluates waits for the boundary, an edit from a view (a mute, a knob) plays at once. */
export function evalTiming(origin: EvalOrigin): EvalTiming {
	return origin === 'view' ? 'now' : 'boundary';
}

/** A timing from a message; undefined (the boundary) when it is none. */
export function readEvalTiming(value: unknown): EvalTiming | undefined {
	return value === 'now' || value === 'boundary' ? value : undefined;
}
