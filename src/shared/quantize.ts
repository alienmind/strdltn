// The global launch quantization, as Live's Transport bar has it: the grid on which a launch (a scene, a clip, a jump
// to a section) and an evaluation of the song take effect. Its meaning here: the song is not expected to change until
// the next boundary, so everything up to there is known (the horizon of render-ahead, src/shared/renderAhead.ts).
//
// For now only render-ahead reads it, from its setting; the design that makes it the song's (a `// @quantize` comment,
// a menu in Music Controls, the launches and evaluations on its grid) is in doc/NEW_FEATURES.md. One bar is one cycle
// (four beats), as Music Controls count. The grid starts at cycle 0, as Live's starts at bar 1. A triplet value is two
// thirds of its straight one: 1/4T is a sixth of a bar. `none` is immediate: the first cycle the scheduler has not
// queried yet.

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
 * `committed`, the end of what is already on its way to the speakers (the scheduler's `lastEnd`, or the end of what
 * render-ahead has rendered). `none`: `committed` itself, the change is immediate.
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

