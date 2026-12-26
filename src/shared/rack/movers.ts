// The things that move a control inside superdough: its LFO (of a filter's cutoff, a wavetable's position, a tremolo,
// `.lfo({...})`), as waves the cards draw. The shapes are superdough 1.3.0's (worklets.mjs, `waveshapes`), which are
// not the pattern signals of the same names: `ramp` rises here and `saw` falls.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to movers.test.ts first.
import type { RackCard } from './types.ts';
import { playedValue } from './played.ts';
import { LFO_SHAPE_NAMES } from './ranges.ts';

export type MoverShape = (typeof LFO_SHAPE_NAMES)[number];

/** The shape a written value names: a name, or a number by index; else the triangle, as superdough reads it. */
export function moverShape(written: string | undefined): MoverShape {
	const text = (written ?? '').trim().replace(/^["'`]|["'`]$/g, '');
	if (text === 'triangle') return 'tri';
	if (/^\d+$/.test(text)) return LFO_SHAPE_NAMES[Number(text) % LFO_SHAPE_NAMES.length] ?? 'tri';
	return (LFO_SHAPE_NAMES as readonly string[]).includes(text) ? (text as MoverShape) : 'tri';
}

/** The LFO at a place of its turn, 0 to 1. `skew` is where the triangle peaks and where the square falls. */
export function moverAt(shape: MoverShape, turn: number, skew = 0.5): number {
	const p = turn - Math.floor(turn);
	switch (shape) {
		case 'sine':
			return Math.sin(2 * Math.PI * p) * 0.5 + 0.5;
		case 'ramp':
			return p;
		case 'saw':
			return 1 - p;
		case 'square':
			return p >= skew ? 0 : 1;
		case 'tri':
			return p >= skew ? (1 - p) / (1 - skew || 1) : p / (skew || 1);
	}
}

export interface Mover {
	shape: MoverShape;
	/** Turns a second. */
	rate: number;
	depth: number;
	skew: number;
	offset: number;
}

/** The LFO a card writes with the calls that start with `prefix` (`lp`, `wt`), or undefined when it writes none. */
export function moverOf(card: RackCard, prefix: string, cps: number, defaults: { depth: number; offset: number }): Mover | undefined {
	const written = (name: string) => card.params.find((p) => p.name === `${prefix}${name}` && p.kind !== 'missing');
	if (!['rate', 'depth', 'depthfrequency', 'shape', 'skew', 'sync'].some(written)) return undefined;
	const value = (name: string) => playedValue(card, `${prefix}${name}`);
	const sync = value('sync');
	return {
		shape: moverShape(written('shape')?.text),
		rate: sync !== undefined ? sync * cps : (value('rate') ?? cps),
		depth: value('depth') ?? defaults.depth,
		skew: value('skew') ?? 0.5,
		offset: value('dc') ?? defaults.offset,
	};
}

/** The LFO over `seconds`, `points` values: what it adds to its control, as a share of the control's own value. */
export function moverWave(mover: Mover, seconds: number, points = 129): number[] {
	return Array.from({ length: points }, (_, i) => (moverAt(mover.shape, (i / (points - 1)) * seconds * mover.rate, mover.skew) + mover.offset) * mover.depth);
}

/** The gain of superdough's tremolo over `seconds`: down to `1 - depth`, clipped at 1, on the curve it uses (1.5). */
export function tremoloWave(card: RackCard, cps: number, seconds: number, points = 129): number[] {
	const sync = playedValue(card, 'tremolosync');
	const rate = sync !== undefined ? sync * cps : (playedValue(card, 'tremolo') ?? 1);
	const depth = playedValue(card, 'tremolodepth') ?? 1;
	const shape = card.params.find((p) => p.name === 'tremoloshape' && p.kind !== 'missing')?.text;
	const skew = playedValue(card, 'tremoloskew') ?? (shape ? 0.5 : 1);
	const phase = playedValue(card, 'tremolophase') ?? 0;
	return Array.from({ length: points }, (_, i) => {
		const at = moverAt(moverShape(shape), (i / (points - 1)) * seconds * rate + phase, skew);
		return Math.min(1, Math.max(1 - depth, 0) + Math.min(1, Math.max(0, at * depth) ** 1.5));
	});
}
