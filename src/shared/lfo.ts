// The LFO drawer of the Faders view: a slider of a part replaced by one of Strudel's
// continuous signals, `sine.slow(4).range(0.2, 0.8)`, and put back again. See "LFO drawer"
// under "Mixer" in doc/ARCHITECTURE.md.
//
// The written form carries what it replaced in a comment right after it:
//
//   .gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)
//   .lpf(saw.range(200, 2000)/*lfo slider(800, 200, 4000)*/)
//
// so Remove LFO can put the slider back from the text alone, after a reload, an undo or a
// hand edit. A slider held in a `const` stays declared (the Faders view then shows it as
// not used); an inline slider lives on in the comment. The song still plays on strudel.cc,
// a comment is nothing to the transpiler.
//
// To change the behavior, add a case to lfo.test.ts first.
import type { Edits } from './chains.ts';
import { placeMarks, sliderSiteEdits } from './marks.ts';
import { LFO_SHAPES, type Lfo, type LfoShape, lfoExpression } from './lfoShape.ts';

export { LFO_SHAPES, type Lfo, type LfoShape, lfoExpression, lfoValue, shapeAt } from './lfoShape.ts';

export interface LfoInCode extends Lfo {
	/** Its place in the order of the code: what an edit or Remove names. */
	index: number;
	/** The written LFO and its comment. */
	from: number;
	to: number;
	/** What it replaced: a constant's name or the slider call as it was written. */
	source: string;
	/** The part it is in, by index, when it is in one. */
	chain?: number;
	/** The call it feeds: "gain", "lpf". */
	call?: string;
}

const NUMBER = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*`;
const WRITTEN = new RegExp(String.raw`\b(${LFO_SHAPES.join('|')})(?:\.(slow|fast)\(${NUMBER}\))?\.range\(${NUMBER},${NUMBER}\)\/\*lfo ([\s\S]*?)\*\/`, 'g');

/** Every LFO the drawer wrote into the song, in the order of the code. */
export function readLfos(code: string): LfoInCode[] {
	const found: LfoInCode[] = [];
	for (const match of code.matchAll(WRITTEN)) {
		const [, shape, how, rate, min, max, source = ''] = match;
		const n = rate === undefined ? 1 : Number(rate);
		if (!(n > 0)) continue;
		found.push({
			index: found.length,
			from: match.index!,
			to: match.index! + match[0].length,
			shape: shape as LfoShape,
			period: how === 'fast' ? 1 / n : n,
			min: Number(min),
			max: Number(max),
			source: source.trim(),
		});
	}
	return placeMarks(code, found).map((lfo, index) => ({ ...lfo, index }));
}

/**
 * Apply in the drawer: the slider `slider` (its index in `readChains`) is replaced by the
 * LFO. An inline slider is replaced where it is written, its `.knob(cc)` with it. A slider
 * in a `const` is replaced where part `chain` uses it (every use when `chain` is
 * undefined), and the `const` stays.
 */
export function lfoEdits(code: string, slider: number, lfo: Lfo, chain?: number): Edits {
	const expression = lfoExpression(lfo);
	return sliderSiteEdits(code, slider, (source) => `${expression}/*lfo ${source}*/`, chain);
}

/** A new shape, rate or range for LFO `index`, in place. */
export function lfoUpdateEdits(code: string, index: number, lfo: Lfo): Edits {
	const found = readLfos(code)[index];
	if (!found) return { refused: 'No such LFO' };
	return { edits: [{ from: found.from, to: found.to, insert: `${lfoExpression(lfo)}/*lfo ${found.source}*/` }] };
}

/** Remove LFO: what it replaced goes back in its place. */
export function lfoRemoveEdits(code: string, index: number): Edits {
	const found = readLfos(code)[index];
	if (!found) return { refused: 'No such LFO' };
	return { edits: [{ from: found.from, to: found.to, insert: found.source }] };
}
