// The Rhythm Generator of a Push at the bottom right of the pads: four lanes, for the length of a pattern, how many hits it has,
// how they are spread and where it starts. Spread evenly it is an Euclid rhythm, and the code says so: `bd(5,16)`. Every
// other spread is written as steps.
import { euclid } from '../euclid.ts';
import type { RowRhythm } from '../rack/drums.ts';
import type { LightColor } from './model.ts';
import type { SurfaceSteps } from './notePads.ts';

/** A pattern has at most as many steps, each a sixteenth. */
export const RHYTHM_STEPS = 16;
const LANE_PADS = 4;

export interface Rhythm {
	length: number;
	density: number;
	/** 0: evenly spread. Each of the others is another choice of steps, with the first hit where it is. */
	variation: number;
	/** In steps, later. */
	offset: number;
}

const LANES = ['length', 'density', 'variation', 'offset'] as const;
type Lane = (typeof LANES)[number];
const NAMES: Record<Lane, string> = { length: 'Length', density: 'Density', variation: 'Variation', offset: 'Offset' };

/** The ways to choose `k` of `n`. */
function choices(n: number, k: number): number {
	let ways = 1;
	for (let i = 1; i <= k; i++) ways = (ways * (n - k + i)) / i;
	return k < 0 || k > n ? 0 : Math.round(ways);
}

/** How many spreads a pattern has: its first hit stays. */
export const spreads = ({ length, density }: Pick<Rhythm, 'length' | 'density'>): number => (density < 1 ? 1 : choices(length - 1, density - 1));

/** The place of a spread among all with as many hits, which are in the order of their steps. */
function rankOf(steps: readonly boolean[]): number {
	let left = steps.filter(Boolean).length - 1;
	let rank = 0;
	for (let i = 1; i < steps.length && left > 0; i++) {
		if (steps[i]) left--;
		else rank += choices(steps.length - i - 1, left - 1);
	}
	return rank;
}

function spreadAt(rank: number, length: number, density: number): boolean[] {
	let left = density - 1;
	return Array.from({ length }, (_, i) => {
		if (!i) return density > 0;
		const before = choices(length - i - 1, left - 1);
		if (left > 0 && rank < before) {
			left--;
			return true;
		}
		rank -= left > 0 ? before : 0;
		return false;
	});
}

const turned = (steps: readonly boolean[], by: number) => steps.map((_, i) => steps[(((i - by) % steps.length) + steps.length) % steps.length] ?? false);

/** The steps of a rhythm, and the ring when it is an Euclid one. */
export function rhythmSteps({ length, density, variation, offset }: Rhythm): RowRhythm {
	const even = euclid(density, length, 0);
	const all = spreads({ length, density });
	const base = variation % all ? spreadAt((rankOf(even) + variation) % all, length, density) : even;
	return { hits: turned(base, offset).map(Number), ...(variation % all ? {} : { ring: { k: density, n: length, r: offset } }) };
}

/** A rhythm with these hits. Several have the same: the one that starts at the first hit, or the even one. */
export function rhythmOf(row: readonly number[]): Rhythm {
	const steps = Array.from({ length: Math.min(RHYTHM_STEPS, row.length || RHYTHM_STEPS) }, (_, i) => (row[i] ?? 0) > 0);
	const [length, density] = [steps.length, steps.filter(Boolean).length];
	const even = euclid(density, length, 0);
	const same = (by: number) => turned(even, by).every((hit, i) => hit === steps[i]);
	const offset = Array.from({ length }, (_, by) => by).find(same);
	if (offset !== undefined) return { length, density, variation: 0, offset };
	const first = steps.indexOf(true);
	const all = spreads({ length, density });
	return { length, density, variation: (rankOf(turned(steps, -first)) - rankOf(even) + all) % all, offset: first };
}

/** The steps of a row in sixteenths, whatever they are shown in. */
export function sixteenths({ hits, rate }: Pick<SurfaceSteps, 'hits' | 'rate'>): number[] {
	const row = new Array<number>(Math.ceil((hits.length * RHYTHM_STEPS) / rate)).fill(0);
	hits.forEach((hit, i) => {
		const at = Math.floor((i * RHYTHM_STEPS) / rate + 1e-9);
		row[at] = Math.max(row[at] ?? 0, hit);
	});
	return row;
}

/** The values of one pad of a lane, from the one a first press takes. */
function valuesOf(lane: Lane, pad: number, { length, density }: Rhythm): number[] {
	const downFrom = (top: number, bottom: number) => Array.from({ length: Math.max(1, top - bottom) }, (_, i) => top - i);
	if (lane === 'length') return downFrom((pad + 1) * LANE_PADS, pad * LANE_PADS);
	if (lane === 'density') return downFrom(Math.round(((pad + 1) * length) / LANE_PADS), pad ? Math.round((pad * length) / LANE_PADS) : -1);
	const all = lane === 'variation' ? spreads({ length, density }) : length;
	const from = Math.ceil((pad * all) / LANE_PADS);
	return Array.from({ length: Math.ceil(((pad + 1) * all) / LANE_PADS) - from }, (_, i) => from + i);
}

/** A rhythm with its lanes inside what the length and the hits allow. */
function fitted(rhythm: Rhythm): Rhythm {
	const density = Math.min(rhythm.density, rhythm.length);
	return { ...rhythm, density, variation: rhythm.variation % spreads({ length: rhythm.length, density }), offset: rhythm.offset % rhythm.length };
}

export class PadRhythm {
	/** What was made last: the steps do not say it all. */
	private made?: { of: string; hits: string; rhythm: Rhythm };

	/** `of`: the sound; `row`: its steps in sixteenths. */
	now(of: string, row: readonly number[]): Rhythm {
		return this.made?.of === of && this.made.hits === row.map((hit) => Number(hit > 0)).join('') ? this.made.rhythm : rhythmOf(row);
	}

	/** A press on pad `pad` of lane `lane`, both from the bottom left: the first value of the pad, and the next one with each press more. */
	press(of: string, row: readonly number[], lane: number, pad: number): { rhythm: Rhythm; text: string } {
		const name = LANES[lane] ?? 'length';
		const before = this.now(of, row);
		const values = valuesOf(name, pad, before);
		const value = values[(values.indexOf(before[name]) + 1) % values.length] ?? before[name];
		const rhythm = fitted({ ...before, [name]: value });
		this.made = { of, hits: rhythmSteps(rhythm).hits.join(''), rhythm };
		return { rhythm, text: `${NAMES[name]}: ${value}${name === 'variation' ? ` of ${spreads(before)}` : ''}` };
	}

	/** White on the pad each lane is at. A lane with one value has no light. */
	light(rhythm: Rhythm, lane: number, pad: number, color: string): LightColor {
		const name = LANES[lane] ?? 'length';
		if (name === 'variation' && spreads(rhythm) < 2) return undefined;
		const values = valuesOf(name, pad, rhythm);
		if (!values.length) return undefined;
		return values.includes(rhythm[name]) ? { hex: '#ffffff' } : { hex: color, dim: true };
	}
}
