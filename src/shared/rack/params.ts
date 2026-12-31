// The knobs of a card: what an argument of a call is (a slider, a plain number, a pattern, a name) and what it turns
// between (ranges.ts).
import { type MixerModel, numberOf } from '../chains.ts';
import type { AstNode as Node } from '../ast.ts';
import { type Followed, followedText } from '../follow.ts';
import { argSpec, KNOWN } from './ranges.ts';
import type { ParamSpec, RackParam, Signature } from './types.ts';
import type { SpineItem } from './spine.ts';

/** A number as the code writes it: `.5`, `"2"`, or a fraction such as `1/8`, which a knob replaces with its value. */
export function literalNumber(node: Node): number | undefined {
	const n = numberOf(node);
	if (n !== undefined) return n;
	if (node?.type === 'BinaryExpression' && node.operator === '/') {
		const over = numberOf(node.left);
		const under = numberOf(node.right);
		return over !== undefined && under ? over / under : undefined;
	}
	if (node?.type === 'Literal' && typeof node.value === 'string' && /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(node.value)) return Number(node.value);
	return undefined;
}

function baseParam(name: string, call: string | undefined, spec: ParamSpec): RackParam {
	return { name, ...(call ? { call } : {}), label: spec.label, kind: 'missing', min: spec.min, max: spec.max, def: spec.def, ...(spec.log ? { log: true } : {}), ...(spec.step ? { step: spec.step } : {}), ...(spec.unit ? { unit: spec.unit } : {}), ...(spec.options ? { options: spec.options } : {}) };
}

/** A slider (with or without its `.knob(cc)`), inline or through a constant that holds one. */
function sliderOf(model: MixerModel, arg: Node): MixerModel['sliders'][number] | undefined {
	const node = arg.type === 'CallExpression' && arg.callee.property?.name === 'knob' ? arg.callee.object : arg;
	if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'slider') return model.sliders.find((s) => s.from === node.arguments[0]?.start);
	return node.type === 'Identifier' ? model.sliders.find((s) => s.constant === node.name) : undefined;
}

/** The range of a knob on a number the code writes beyond it: as far as the number, so the knob says what plays. */
function reaching(spec: ParamSpec, value: number): { min: number; max: number } {
	const [min, max] = [spec.min, spec.max];
	return spec.options || (spec.log && value <= 0) ? { min, max } : { min: Math.min(min, value), max: Math.max(max, value) };
}

export function paramOf(code: string, model: MixerModel, name: string, call: string | undefined, spec: ParamSpec, arg: Node | undefined, shift: number): RackParam {
	const base = baseParam(name, call, spec);
	if (!arg) return base;
	// `x / 2` of a helper with the part's number for `x`: no one place in the code holds it.
	if ((arg as Followed).origin) return { ...base, text: followedText(code, arg), kind: spec.text ? 'text' : 'modulated' };
	const from = arg.start + shift;
	const to = arg.end + shift;
	const at = { from, to, text: code.slice(from, to) };
	if (spec.text) return { ...base, ...at, kind: 'text' };
	// Not in a comment: a bypassed slider does not move anything.
	const slider = shift ? undefined : sliderOf(model, arg);
	if (slider) return { ...base, ...at, kind: 'slider', slider: slider.index, value: slider.value, min: slider.min, max: slider.max, ...(slider.step ? { step: slider.step } : {}) };
	const value = literalNumber(arg);
	if (value !== undefined) return { ...base, ...at, ...reaching(spec, value), kind: 'literal', value };
	return { ...base, ...at, kind: 'modulated', ...(code.startsWith('/*lfo ', to) ? { lfo: true } : {}) };
}

/** `rev` in `.someCycles(rev)`, `n("<0 3>")` in `.add(...)`: the reference has no name for it, and it is the change the call makes. */
const named = (spec: ParamSpec, arg: Node): ParamSpec => (/^arg \d+$/.test(spec.label) && (arg.type === 'Identifier' || arg.type === 'CallExpression') ? { ...spec, label: 'change' } : spec);

const isFunction = (arg: Node) => arg?.type === 'ArrowFunctionExpression' || arg?.type === 'FunctionExpression';

/**
 * A knob or a text per argument of a call that is its own card, named `<call>#<n>`: as KNOWN says, else as the
 * reference declares the argument, else as the code writes it. A function is left out. When the reference declares
 * a number after the last argument written, and every argument written is a plain number, it is a missing knob that writes
 * `, <value>` before the closing parenthesis: one control per declared argument, without guessing at a pattern (`adsr` declares four, and takes them as one `"a:d:s:r"`).
 */
export function argParams(code: string, model: MixerModel, item: SpineItem, signature: Signature | undefined): RackParam[] {
	const declared = signature?.params ?? [];
	const known = KNOWN[item.name] ? item.name : (signature?.name ?? item.name);
	const params = item.args.flatMap((arg: Node, i: number) => {
		if (isFunction(arg) || declared[i]?.type === 'function') return [];
		const spec = argSpec(known, i, declared[i], literalNumber(arg));
		return [paramOf(code, model, `${item.name}#${i}`, item.name, named(spec, arg), arg, item.shift)];
	});
	const next = item.args.length;
	const more = declared[next];
	if (!more || item.comment !== undefined || !/\bnumber\b/.test(more.type) || !item.args.every((arg: Node) => literalNumber(arg) !== undefined)) return params;
	const spec = argSpec(known, next, more, undefined);
	if (spec.text) return params;
	const at = item.end - 1;
	return [...params, { ...baseParam(`${item.name}#${next}`, item.name, spec), insert: { at, before: next ? ', ' : '' } }];
}
