// In-place marks: a value written where a slider was, with a comment right after it that keeps what it replaced.
//
//   .gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)               the LFO drawer (lfo.ts)
//   .gain(arrange([4, saw.range(0.2, 0.8).slow(4)])/*auto VOL*/)  an automation lane (autoCode.ts)
//   .lpf(BUILDUP.range(200, 4000)/*macro slider(800, 200, 4000)*/) a macro mapping (macroCode.ts)
//
// The song plays on strudel.cc as it is: a comment is nothing to the transpiler. Reading the comment back gives the
// slider again, after a reload, an undo or a hand edit. This file holds what the three share: where a slider is used
// (the places a mark is written) and which part and call a mark sits in.
//
// To change the behavior, add a case to marks.test.ts first.
import { type AstNode as Node, parseSong } from './ast.ts';
import { type ReplacedSlider, sliderSites } from './automation.ts';
import { chainStatements, type Edits, isReference, isSliderCall, type MixerModel, readChains, walk } from './chains.ts';

export interface Placed {
	from: number;
	to: number;
	/** The part it is in, by index, when it is in one. */
	chain?: number;
	/** The call it feeds: "gain", "lpf". */
	call?: string;
}

/**
 * The part and the call of each mark, from the tree. A mark inside a string is not a mark and is left out. When the code
 * does not parse, the marks come back as found, without a part.
 */
export function placeMarks<T extends { from: number; to: number }>(code: string, found: T[]): (T & Placed)[] {
	if (!found.length) return [];
	let program: Node;
	try {
		program = parseSong(code);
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
	return found
		.filter((mark) => !strings.some(([a, b]) => mark.from > a && mark.from < b))
		.map((mark) => {
			const chain = statements.findIndex((s: Node) => mark.from >= s.start && mark.to <= s.end);
			// The innermost call whose arguments hold it.
			let call: Node | undefined;
			for (const node of calls) {
				const args = node.arguments as Node[];
				if (!args.length || mark.from < args[0].start || mark.from >= args[args.length - 1].end) continue;
				if (!call || node.start >= call.start) call = node;
			}
			return { ...mark, chain: chain >= 0 ? chain : undefined, call: call?.callee.property.name };
		});
}

/**
 * The edits that write `replace(source)` where slider `slider` (its index in `readChains`) is used. An inline slider is
 * replaced where it is written, its `.knob(cc)` with it, and `source` is the call as written. A slider in a `const` is
 * replaced where part `chain` uses it (every use when `chain` is undefined), the `const` stays, and `source` is its name.
 */
export function sliderSiteEdits(code: string, slider: number, replace: (source: string) => string, chain?: number): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const target = model.sliders[slider];
	if (!target) return { refused: 'No such slider' };
	const program = parseSong(code);
	if (target.constant) {
		const statement = chain === undefined ? undefined : chainStatements(code)[chain];
		const edits: { from: number; to: number; insert: string }[] = [];
		walk(program, [], (node, parents) => {
			if (node.type !== 'Identifier' || node.name !== target.constant || !isReference(node, parents[parents.length - 1])) return;
			if (statement && (node.start < statement.start || node.end > statement.end)) return;
			edits.push({ from: node.start, to: node.end, insert: replace(target.constant!) });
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
	return { edits: [{ from: call.start, to: call.end, insert: replace(original) }] };
}

/** A constant's name, as a mark's source holds it when the slider was in a `const`. */
export const isConstantName = (source: string): boolean => /^[A-Za-z_$][\w$]*$/.test(source);

/** The comment of a mark that took an inline slider's place. One that is off (`auto off`) has its slider in the code. */
const IN_PLACE = /\/\*(?:auto|macro|lfo) slider\((?:(?!\*\/)[\s\S])*\*\//g;

/** The inline sliders that a mark stands for now: a curve that plays, a macro or an LFO in the slider's place. */
export function replacedSliders(code: string): ReplacedSlider[] {
	// The comment comes right after the value it belongs to: the value's last character is inside the call's argument.
	return placeMarks(code, [...code.matchAll(IN_PLACE)].map((match) => ({ from: match.index - 1, to: match.index })));
}

/**
 * The name of each mark, as automation lanes and macro mappings call a slider (`sliderSites` in automation.ts): its
 * constant, else the name of the slider it stands for. Marks of one constant share its name.
 */
export function markKeys(code: string, marks: readonly (Placed & { source: string })[], model: Pick<MixerModel, 'chains' | 'sliders'> | undefined): string[] {
	const sites = sliderSites(model ?? { chains: [], sliders: [] }, replacedSliders(code));
	return marks.map((mark, index) => {
		if (isConstantName(mark.source)) return mark.source;
		return sites.find((site) => site.from >= mark.from && site.from < mark.to)?.key ?? `slider ${index + 1}`;
	});
}

/** The range of a mark's slider: the numbers of `slider(value, min, max)` in its source, or the constant's slider. */
export function sourceRange(source: string, model: Pick<MixerModel, 'sliders'> | undefined): { value: number; min: number; max: number; step?: number } | undefined {
	if (isConstantName(source)) {
		const slider = model?.sliders.find((s) => s.constant === source);
		return slider && { value: slider.value, min: slider.min, max: slider.max, ...(slider.step !== undefined ? { step: slider.step } : {}) };
	}
	const parsed = readChains(`const __S = ${source}`);
	const slider = 'error' in parsed ? undefined : parsed.sliders[0];
	return slider && { value: slider.value, min: slider.min, max: slider.max, ...(slider.step !== undefined ? { step: slider.step } : {}) };
}

/** Edits sorted from the end of the text, so each applies to the text as it was. False when two overlap. */
export function sortEdits(edits: { from: number; to: number; insert: string }[]): { from: number; to: number; insert: string }[] | undefined {
	const sorted = [...edits].sort((a, b) => b.from - a.from);
	let later = sorted[0];
	for (const edit of sorted.slice(1)) {
		if (later && edit.to > later.from) return undefined;
		later = edit;
	}
	return sorted;
}
