// The chain inside a function of the song: `pat.s("sawtooth").lpf(180).lpenv(amount)` of
// `register('acid', (amount, pat) => pat.s("sawtooth").lpf(180).lpenv(amount))`, so the Rack can show and write it as it
// does the chain of a part. See "Shared devices" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to functionBody.test.ts first.
import type { AstNode as Node } from './ast.ts';
import { isReference, walk } from './chainWalk.ts';

export interface FunctionBody {
	/** What the function calls its arguments, and last the pattern. The same names elsewhere in the song are others. */
	names: string[];
	/** The chain. */
	expression: Node;
	/** Where the comments that belong to the chain can be: from its start to the end of the `register(...)`. */
	from: number;
	to: number;
	/** Every place the chain reads an argument (not the pattern). */
	uses: { name: string; from: number; to: number }[];
}

export const isFunction = (node: Node): boolean => node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';

/** The one expression a function gives back. Undefined when it does more than that. */
function resultOf(fn: Node): Node | undefined {
	if (fn.body.type !== 'BlockStatement') return fn.body;
	const [only, ...more] = fn.body.body as Node[];
	return only?.type === 'ReturnStatement' && !more.length ? (only.argument ?? undefined) : undefined;
}

/** A function between `node` and the chain has a name of its own like this one: it means that. */
const hidden = (name: string, parents: Node[]): boolean => parents.some((parent) => isFunction(parent) && (parent.params as Node[]).some((param) => bindsName(param, name)));

function bindsName(param: Node, name: string): boolean {
	let found = false;
	walk(param, [], (node) => void (node.type === 'Identifier' && node.name === name && (found = true)));
	return found;
}

/** The references in `expression` to a name of `names` that no function inside takes for itself. */
export function readsOf(expression: Node, names: ReadonlySet<string>): { name: string; from: number; to: number }[] {
	const found: { name: string; from: number; to: number }[] = [];
	walk(expression, [], (node, parents) => {
		if (node.type !== 'Identifier' || !names.has(node.name) || !isReference(node, parents.at(-1)) || hidden(node.name, parents)) return;
		// `{ amount }` is one name in the code and two in the tree.
		if (!found.some((one) => one.from === node.start)) found.push({ name: node.name, from: node.start, to: node.end });
	});
	return found;
}

/** The chain of what `call`, a `register(...)`, declares. Undefined for a function with more than one statement, or with no chain. */
export function functionBody(call: Node): FunctionBody | undefined {
	const fn = call.arguments[1] as Node | undefined;
	if (!fn || !isFunction(fn) || fn.async || fn.generator || !fn.params.length) return undefined;
	const names = (fn.params as Node[]).map((param) => (param.type === 'Identifier' ? (param.name as string) : undefined));
	const expression = resultOf(fn);
	const known = names.flatMap((name) => name ?? []);
	if (known.length !== names.length || !expression) return undefined;
	const pattern = expression.type === 'Identifier' && expression.name === known.at(-1);
	if (!pattern && expression.type !== 'CallExpression') return undefined;
	return { names: known, expression, from: expression.start, to: call.end, uses: readsOf(expression, new Set(known.slice(0, -1))) };
}
