// The sliders of a song for the Mixer's model (chains.ts): every `slider(...)` in the order of the code, the constants
// that hold them, and where each is used: in which chain, as the argument of which call.
import type { MixerChain, MixerSlider } from './chains.ts';
import { feedingCall, isReference, isSliderCall, lineOf, numberOf, walk } from './chainWalk.ts';
import { sliderLabel } from './context.ts';
import type { AstNode as Node } from './ast.ts';
import { must } from './must.ts';

/** A place a slider is used and the call it feeds there, for the members of a stack. */
export interface SliderUse {
	slider: number;
	at: number;
	call?: string;
}

/** The sliders, with their labels, chains and constants, and every use. Sets the gain and controls of `chains`. */
export function readSliders(code: string, program: Node, statements: Node[], chains: MixerChain[]): { sliders: MixerSlider[]; uses: SliderUse[] } {
	const { sliders, sliderAt } = sliderCalls(code, program);
	const { constants, definitions } = sliderConstants(statements, sliderAt, sliders);
	const uses = sliderUses(program, chains, sliders, sliderAt, constants, definitions);
	return { sliders, uses };
}

/** Every `slider(...)` call, in the order of the code, and the index of each call's node. */
function sliderCalls(code: string, program: Node): { sliders: MixerSlider[]; sliderAt: Map<Node, number> } {
	const sliders: MixerSlider[] = [];
	const sliderAt = new Map<Node, number>();
	walk(program, [], (node, parents) => {
		if (!isSliderCall(node)) return;
		const [value, min, max, step] = node.arguments as Node[];
		const member = parents[parents.length - 1];
		const call = parents[parents.length - 2];
		const knob =
			member?.type === 'MemberExpression' && member.object === node && member.property?.name === 'knob' && call?.type === 'CallExpression' && call.callee === member
				? numberOf(call.arguments[0])
				: undefined;
		sliderAt.set(node, sliders.length);
		sliders.push({
			index: sliders.length,
			from: value.start,
			to: value.end,
			value: numberOf(value) ?? 0,
			min: numberOf(min) ?? 0,
			max: numberOf(max) ?? 1,
			step: numberOf(step),
			label: '',
			detail: sliderLabel(code, value.start).text,
			chains: [],
			...(knob === undefined ? {} : { knob, ...lineOf(code, value.start) }),
		});
	});

	return { sliders, sliderAt };
}

/**
 * Constants that hold sliders: `const KICK_VOL = slider(...)`, and constants made of
 * those, `const LOUD = KICK_VOL.mul(2)`. Only top level `const`: a `let` can change.
 */
function sliderConstants(statements: Node[], sliderAt: Map<Node, number>, sliders: MixerSlider[]): { constants: Map<string, Set<number>>; definitions: Node[] } {
	const constants = new Map<string, Set<number>>();
	/** The declarations of those constants. What is inside them is a definition, not a use. */
	const definitions: Node[] = [];
	for (const statement of statements) {
		if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') continue;
		for (const declarator of statement.declarations as Node[]) {
			if (declarator.id?.type !== 'Identifier' || !declarator.init) continue;
			const held = new Set<number>();
			const own: number[] = [];
			walk(declarator.init, [], (node) => {
				const index = sliderAt.get(node);
				if (index !== undefined) {
					held.add(index);
					own.push(index);
				}
				if (node.type === 'Identifier') constants.get(node.name)?.forEach((i) => held.add(i));
			});
			if (!held.size) continue;
			constants.set(declarator.id.name, held);
			definitions.push(declarator);
			const [only] = own;
			if (own.length === 1 && only !== undefined) must(sliders[only], 'the slider of a constant').constant = declarator.id.name;
		}
	}

	return { constants, definitions };
}

/** Where each slider is used: in which chain, as the argument of which call. */
function sliderUses(program: Node, chains: MixerChain[], sliders: MixerSlider[], sliderAt: Map<Node, number>, constants: Map<string, Set<number>>, definitions: Node[]): SliderUse[] {
	const used = new Set<number>();
	/** Every place a slider is used and the call it feeds there, for the members of a stack. */
	const uses: SliderUse[] = [];
	const chainOf = (position: number) => chains.findIndex((chain) => chain.from <= position && position < chain.to);
	walk(program, [], (node, parents) => {
		const parent = parents[parents.length - 1];
		let held: number[] = [];
		const direct = sliderAt.get(node);
		if (direct !== undefined) held = [direct];
		else if (node.type === 'Identifier' && constants.has(node.name) && isReference(node, parent)) held = [...constants.get(node.name)!];
		if (!held.length || definitions.some((d) => parents.includes(d))) return;
		const chain = chainOf(node.start);
		const call = feedingCall(node, parents);
		for (const index of held) {
			const slider = must(sliders[index], 'a used slider');
			used.add(index);
			uses.push({ slider: index, at: node.start, call });
			if (!slider.label && call) slider.label = call;
			if (chain >= 0 && !slider.chains.includes(chain)) {
				slider.chains.push(chain);
				const target = must(chains[chain], 'the chain of a slider');
				if (call === 'gain' && target.gain === undefined) target.gain = index;
				else if (target.gain !== index && !target.controls.includes(index)) target.controls.push(index);
			}
		}
	});
	for (const slider of sliders) if (!slider.label) slider.label = slider.detail;
	for (const slider of sliders) if (!used.has(slider.index)) slider.unused = true;
	return uses;
}
