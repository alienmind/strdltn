// The strings of drums whose rows play their own way: `stack("bd*4", "hh*8".rev())`, as the sound of a part or as one of its
// clips. What the calls after a string mean is in stepRows.ts.
import type { AstNode as Node } from './ast.ts';
import { type Literal, miniOf } from './callSpine.ts';

/** One string of a drum part's sound and the calls written after it: `"hh*8".swingBy(0.2, 8)`. */
export interface DrumString {
	literal: Literal;
	/** Each call's name and its arguments as code. */
	calls: { name: string; args: string[] }[];
}

/** All strings of one sound. `from` and `to` span the whole expression, what a write replaces. */
export interface DrumStrings {
	from: number;
	to: number;
	strings: DrumString[];
}

/** `stack("a", "b".rev())` or `"b".rev()`: every item a string, with or without calls after it. Undefined for anything else. */
export function drumStringsOf(code: string, node: Node | undefined): DrumStrings | undefined {
	if (!node || node.type !== 'CallExpression') return undefined;
	const items: (Node | undefined)[] = node.callee.type === 'Identifier' && node.callee.name === 'stack' ? node.arguments : [node];
	const strings = items.map((item) => stringWithCalls(code, item));
	if (!strings.length || strings.some((x) => !x)) return undefined;
	return { from: node.start, to: node.end, strings: strings as DrumString[] };
}

function stringWithCalls(code: string, node: Node | undefined): DrumString | undefined {
	const calls: DrumString['calls'] = [];
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
		calls.unshift({ name: node.callee.property.name, args: (node.arguments as Node[]).map((a) => code.slice(a.start, a.end)) });
		node = node.callee.object;
	}
	const literal = miniOf(code, node);
	return literal ? { literal, calls } : undefined;
}
