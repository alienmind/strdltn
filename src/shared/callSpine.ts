// A part's chain of calls and its plain strings, read from the tree of the code: what the clip editors (clip.ts) and the
// clips of a part (partClips.ts) both need to find the string they write.
import type { AstNode as Node } from './ast.ts';

/** A string literal in the code: where its text starts and ends (inside the quotes), and the text. */
export interface Literal {
	from: number;
	to: number;
	text: string;
}

export interface SpineCall {
	name: string;
	node: Node;
	args: Node[];
}

/** `note("c").s("saw").lpf(800)` as its calls from the first: note, s, lpf. Undefined when it does not start with a call. */
export function spine(expression: Node): SpineCall[] | undefined {
	const calls: SpineCall[] = [];
	let node = expression;
	for (;;) {
		if (node?.type !== 'CallExpression') return undefined;
		const callee = node.callee;
		if (callee.type === 'Identifier') {
			calls.unshift({ name: callee.name, node, args: node.arguments });
			return calls;
		}
		if (callee.type !== 'MemberExpression' || callee.computed) return undefined;
		calls.unshift({ name: callee.property.name, node, args: node.arguments });
		node = callee.object;
	}
}

/** A plain string: "..." or '...', or a template without `${}`. Undefined for anything else. */
export function literalOf(code: string, node: Node | undefined): Literal | undefined {
	if (!node) return undefined;
	if (node.type === 'Literal' && typeof node.value === 'string') {
		const text = code.slice(node.start + 1, node.end - 1);
		if (text.includes('\\')) return undefined;
		return { from: node.start + 1, to: node.end - 1, text };
	}
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
		const text = code.slice(node.start + 1, node.end - 1);
		if (text.includes('\\')) return undefined;
		return { from: node.start + 1, to: node.end - 1, text };
	}
	return undefined;
}

/**
 * A string Strudel reads as mini-notation: in double quotes or backticks. The transpiler leaves a single-quoted string a
 * plain JavaScript string, so a pattern there is not parsed.
 */
export function miniOf(code: string, node: Node | undefined): Literal | undefined {
	const literal = literalOf(code, node);
	return literal && code[literal.from - 1] !== "'" ? literal : undefined;
}
