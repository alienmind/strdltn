// An ADSR envelope as a picture: where its corners are, and what a corner dragged to a new place writes. The amp
// envelope of the Rack's Amp Envelope card and the filter envelope of its Filter device draw with this.
//
// The picture gives each stage a slot of its own, a quarter of the width: attack, decay, the note held at sustain,
// release. Inside its slot a stage is as wide as the square root of its time over the slot's longest time, so a
// short attack is still a corner the hand can take and a long release does not squeeze the rest. The longest time is
// near the envelope's own times (`fittedScale`), not the knobs' ranges: most envelopes are far shorter than those, and
// would stand squeezed at the left.
//
// To change the behavior, add a case to envelope.test.ts first.

export interface Adsr {
	attack: number;
	decay: number;
	sustain: number;
	release: number;
}

/** The written values of a stage, undefined where the code does not write it. */
export type WrittenAdsr = { [K in keyof Adsr]?: number };

/**
 * superdough 1.3.0's own defaults when no stage is written (helpers.mjs `getADSRValues`): a synth (synth.mjs), a sample
 * (sampler.mjs: its own `envmin` and full sustain) and a filter (helpers.mjs `createFilter`).
 */
export const SYNTH_ADSR: Adsr = { attack: 0.001, decay: 0.05, sustain: 0.6, release: 0.01 };
export const SAMPLE_ADSR: Adsr = { attack: 0.001, decay: 0.001, sustain: 1, release: 0.01 };
export const FILTER_ADSR: Adsr = { attack: 0.005, decay: 0.14, sustain: 0, release: 0.1 };

/**
 * What superdough plays for the stages written (helpers.mjs `getADSRValues`): nothing written is `defaults`; else a
 * stage not written is its minimum, and sustain not written is full when only an attack (or neither attack nor decay)
 * is written, else none. So `.decay(.2)` alone is a decay to silence.
 * @credits Strudel (superdough)
 */
export function adsrOf(written: WrittenAdsr, defaults: Adsr): Adsr {
	const { attack: a, decay: d, sustain: s, release: r } = written;
	if (a === undefined && d === undefined && s === undefined && r === undefined) return { ...defaults };
	const min = 0.001;
	const sustain = s ?? ((a !== undefined && d === undefined) || (a === undefined && d === undefined) ? 1 : min);
	return { attack: Math.max(a ?? 0, min), decay: Math.max(d ?? 0, min), sustain: Math.min(sustain, 1), release: Math.max(r ?? 0, 0.01) };
}

/** The longest time of each timed stage: a stage this long fills its slot. The knobs' ranges. */
export interface EnvelopeScale {
	attack: number;
	decay: number;
	release: number;
}

/** A corner of the picture: across 0 to 1 of the width, level 0 to 1. */
export type Corner = readonly [x: number, level: number];

/** The longest times a picture is drawn at, in seconds. */
const SPANS = [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16];
/** How much longer than its longest stage a picture is, so the corner of that stage can be dragged on. */
const ROOM = 1.2;

/** The scale that shows `adsr` large: one time for all its stages, so they compare, and none longer than its knob goes. */
export function fittedScale({ attack, decay, release }: Adsr, most: EnvelopeScale): EnvelopeScale {
	const needed = Math.max(attack, decay, release) * ROOM;
	const span = SPANS.find((s) => s >= needed) ?? Infinity;
	return { attack: Math.min(span, most.attack), decay: Math.min(span, most.decay), release: Math.min(span, most.release) };
}

const SLOT = 0.25;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const width = (time: number, longest: number) => SLOT * Math.sqrt(clamp01(time / (longest || 1)));

/**
 * The five corners of the picture: the start, the top of the attack, the end of the decay, the start of the release
 * and the end. The last four are the ones a hand drags (1 to 4).
 */
export function envelopeCorners(adsr: Adsr, scale: EnvelopeScale): [Corner, Corner, Corner, Corner, Corner] {
	const peak = width(adsr.attack, scale.attack);
	const decayed = peak + width(adsr.decay, scale.decay);
	const held = decayed + SLOT;
	const sustain = clamp01(adsr.sustain);
	return [
		[0, 0],
		[peak, 1],
		[decayed, sustain],
		[held, sustain],
		[held + width(adsr.release, scale.release), 0],
	];
}

/** The time `dx` stands for, on past its slot as far as the knob goes. */
const timeAt = (dx: number, longest: number, most: number) => Math.min(most, longest * Math.max(0, dx / SLOT) ** 2);

/**
 * What a corner dragged to (x, level) writes: the top of the attack its attack, the end of the decay its decay and
 * sustain, the start of the release its sustain, the end its release. Only the stages that change. `most`: the longest
 * time of each knob, where the picture shows less.
 */
export function dragCorner(adsr: Adsr, scale: EnvelopeScale, corner: number, x: number, level: number, most: EnvelopeScale = scale): Partial<Adsr> {
	const corners = envelopeCorners(adsr, scale);
	switch (corner) {
		case 1:
			return { attack: timeAt(x, scale.attack, most.attack) };
		case 2:
			return { decay: timeAt(x - corners[1][0], scale.decay, most.decay), sustain: clamp01(level) };
		case 3:
			return { sustain: clamp01(level) };
		case 4:
			return { release: timeAt(x - corners[3][0], scale.release, most.release) };
		default:
			return {};
	}
}

/** The corner nearest to (x, y) in pixels among the draggable ones (1 to 4), within `reach` pixels; else -1. */
export function nearestCorner(points: readonly (readonly [number, number])[], x: number, y: number, reach: number): number {
	let best = -1;
	let bestDistance = reach;
	for (let i = 1; i < points.length; i++) {
		const point = points[i];
		if (!point) continue;
		const distance = Math.hypot(point[0] - x, point[1] - y);
		if (distance <= bestDistance) {
			best = i;
			bestDistance = distance;
		}
	}
	return best;
}
