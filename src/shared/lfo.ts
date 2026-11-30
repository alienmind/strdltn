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
import { parse } from 'acorn';
import { chainStatements, type Edits, isReference, isSliderCall, readChains, walk } from './chains.ts';
import { LFO_SHAPES, type Lfo, type LfoShape, lfoExpression } from './lfoShape.ts';

export { LFO_SHAPES, type Lfo, type LfoShape, lfoExpression, lfoValue, shapeAt } from './lfoShape.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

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
		const [, shape, how, rate, min, max, source] = match;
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
	if (!found.length) return found;
	// The part and the call of each, from the tree. A comment inside a string is not an LFO.
	let program: Node;
	try {
		program = parse(code, { ecmaVersion: 2022, allowAwaitOutsideFunction: true, sourceType: 'script' }) as unknown as Node;
	} catch {
		return found;
	}
	const strings: [number, number][] = [];
	const calls: Node[] = [];
	walk(program, [], (node) => {
		if ((node.type === 'Literal' && typeof node.value === 'string') || node.type === 'TemplateLiteral') strings.push([node.start, node.end]);
		if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) calls.push(node);
	});
	const statements = chainStatements(code);
	const real = found.filter((lfo) => !strings.some(([a, b]) => lfo.from > a && lfo.from < b));
	return real.map((lfo, index) => {
		const chain = statements.findIndex((s: Node) => lfo.from >= s.start && lfo.to <= s.end);
		// The innermost call whose arguments hold it.
		let call: Node | undefined;
		for (const node of calls) {
			const args = node.arguments as Node[];
			if (!args.length || lfo.from < args[0].start || lfo.from >= args[args.length - 1].end) continue;
			if (!call || node.start >= call.start) call = node;
		}
		return { ...lfo, index, chain: chain >= 0 ? chain : undefined, call: call?.callee.property.name };
	});
}

/**
 * Apply in the drawer: the slider `slider` (its index in `readChains`) is replaced by the
 * LFO. An inline slider is replaced where it is written, its `.knob(cc)` with it. A slider
 * in a `const` is replaced where part `chain` uses it (every use when `chain` is
 * undefined), and the `const` stays.
 */
export function lfoEdits(code: string, slider: number, lfo: Lfo, chain?: number): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const target = model.sliders[slider];
	if (!target) return { refused: 'No such slider' };
	const program = parse(code, { ecmaVersion: 2022, allowAwaitOutsideFunction: true, sourceType: 'script' }) as unknown as Node;
	const expression = lfoExpression(lfo);
	if (target.constant) {
		const statement = chain === undefined ? undefined : chainStatements(code)[chain];
		const edits: { from: number; to: number; insert: string }[] = [];
		walk(program, [], (node, parents) => {
			if (node.type !== 'Identifier' || node.name !== target.constant || !isReference(node, parents[parents.length - 1])) return;
			if (statement && (node.start < statement.start || node.end > statement.end)) return;
			edits.push({ from: node.start, to: node.end, insert: `${expression}/*lfo ${target.constant}*/` });
		});
		if (!edits.length) return { refused: `No part uses ${target.constant} here` };
		return { edits: edits.sort((a, b) => b.from - a.from) };
	}
	let call: Node | undefined;
	walk(program, [], (node, parents) => {
		if (call || !isSliderCall(node) || node.arguments[0].start !== target.from) return;
		call = node;
		// `slider(...).knob(74)` goes as one: the knob moves a slider that is no longer there.
		for (let i = parents.length - 1; i >= 1; i -= 2) {
			const member = parents[i];
			const outer = parents[i - 1];
			if (member.type === 'MemberExpression' && member.object === call && outer.type === 'CallExpression' && outer.callee === member && member.property?.name === 'knob') call = outer;
			else break;
		}
	});
	if (!call) return { refused: 'The slider was not found in the code' };
	const original = code.slice(call.start, call.end);
	if (original.includes('*/')) return { refused: 'The slider holds */ and cannot go into a comment' };
	return { edits: [{ from: call.start, to: call.end, insert: `${expression}/*lfo ${original}*/` }] };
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
