// A part read through the names it uses: `$grow: bend("96*2", 4).gain(.4)` with
//
//     const bend = (f, p) => freq(f).penv(p).attack(.006)
//
// reads as `freq("96*2").penv(4).attack(.006).gain(.4)`. Two things are followed, at the head of a chain: a `const`, and
// a call of a helper, an arrow function of one expression. The tree that comes out is made of the song's own nodes, so
// every string and number in it still says where it is written: at the call (`"96*2"`), or in the helper (`.006`), where
// an edit changes every part that uses it (`sharedAt`). See "Helpers and constants" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to follow.test.ts first.
import { type AstNode as Node, parseSong } from './ast.ts';
import { constantValues } from './chainRouting.ts';
import { isReference, walk } from './chainWalk.ts';
import { textMemo } from './textMemo.ts';

/**
 * What a node of the followed tree has beside the song's own fields. `origin`: the node of the song it was made from,
 * when something inside it was replaced. `after`: for a call written in a const or a helper, the end of the expression
 * in the part that leads there: a call added there acts on this part alone.
 */
export interface Followed {
	origin?: Node;
	after?: number;
}

/**
 * The chain of `expression` with the const and the helper calls it starts with put in place. The same node when there
 * are none. `own`: names that mean something else here, as the arguments of a function do in its body.
 */
export function follow(program: Node, expression: Node, own: Iterable<string> = []): Node {
	return followHead(expression, constantValues(program.body ?? []), new Set(own));
}

function followHead(node: Node, constants: ReadonlyMap<string, Node>, open: ReadonlySet<string>): Node {
	if (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression') {
		const object = followHead(node.callee.object, constants, open);
		return object === node.callee.object ? node : { ...node, callee: { ...node.callee, object, origin: originOf(node.callee) }, origin: originOf(node) };
	}
	const name = node?.type === 'Identifier' ? node.name : node?.type === 'CallExpression' && node.callee.type === 'Identifier' ? node.callee.name : undefined;
	const value = name === undefined || open.has(name) ? undefined : constants.get(name);
	const body = value && (node.type === 'Identifier' ? chainOf(value) : calledWith(value, node.arguments));
	return body ? writtenElsewhere(followHead(body, constants, new Set([...open, name])), node.end) : node;
}

const originOf = (node: Node): Node => (node as Followed).origin ?? node;

/** A const is followed when it holds a chain or another name; a number, a string or an object is a value, not a chain. */
const chainOf = (value: Node): Node | undefined => (value.type === 'CallExpression' || value.type === 'Identifier' ? value : undefined);

/** The body of the helper `value` with `args` in place of its parameters. Undefined for a function that is more than one expression. */
function calledWith(value: Node, args: Node[]): Node | undefined {
	if (value.type !== 'ArrowFunctionExpression' || !value.expression || value.async || !chainOf(value.body)) return undefined;
	return withArguments(value.params, value.body, args);
}

/** `body` of a function with `args` in place of its `params`. Undefined for an argument that is missing or not plain. */
export function withArguments(params: Node[], body: Node, args: Node[]): Node | undefined {
	if (args.some((arg) => arg.type === 'SpreadElement')) return undefined;
	const given = new Map<string, Node>();
	for (const [i, param] of params.entries()) {
		const name = param.type === 'AssignmentPattern' ? param.left : param;
		const arg = args[i] ?? (param.type === 'AssignmentPattern' ? param.right : undefined);
		if (name.type !== 'Identifier' || !arg) return undefined;
		given.set(name.name, arg);
	}
	return replaced(body, undefined, given);
}

/** `node` with each name of `given` replaced; the nodes without one are the song's own. */
function replaced(node: Node, parent: Node | undefined, given: ReadonlyMap<string, Node>): Node {
	if (node.type === 'Identifier') return isReference(node, parent) ? (given.get(node.name) ?? node) : node;
	const inner = node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression' ? withoutParams(given, node.params) : given;
	let copy: Node | undefined;
	const put = (key: string, value: unknown) => {
		copy ??= { ...node, origin: originOf(node) };
		copy[key] = value;
	};
	for (const [key, value] of children(node)) {
		if (Array.isArray(value)) {
			const next = value.map((child) => (isNode(child) ? replaced(child, node, inner) : child));
			if (next.some((child, i) => child !== value[i])) put(key, next);
		} else if (isNode(value)) {
			const next = replaced(value, node, inner);
			if (next !== value) put(key, next);
		}
	}
	return copy ?? node;
}

const isNode = (value: unknown): value is Node => typeof (value as Node | undefined)?.type === 'string';
const children = (node: Node): [string, unknown][] => Object.entries(node).filter(([key]) => key !== 'origin');

/** Inside a function that has a parameter of the same name, the name is that parameter. */
function withoutParams(given: ReadonlyMap<string, Node>, params: Node[]): ReadonlyMap<string, Node> {
	const own = new Set<string>();
	for (const param of params) walk(param, [], (node) => void (node.type === 'Identifier' && own.add(node.name)));
	return new Map([...given].filter(([name]) => !own.has(name)));
}

/** Every call of the chain says where the part goes on after it. */
function writtenElsewhere(node: Node, after: number): Node {
	if (node?.type !== 'CallExpression') return node;
	const callee = node.callee.type === 'MemberExpression' ? { ...node.callee, object: writtenElsewhere(node.callee.object, after), origin: originOf(node.callee) } : node.callee;
	return { ...node, callee, origin: originOf(node), after };
}

/** The code of a followed node: the song's own text, with what was put in place of its names. */
export function followedText(code: string, node: Node): string {
	const origin = (node as Followed).origin;
	if (!origin) return code.slice(node.start, node.end);
	let out = '';
	let at = origin.start;
	const swap = (before: Node, after: Node) => {
		if (before === after || !isNode(before)) return;
		const text = followedText(code, after);
		out += code.slice(at, before.start) + ((after as Followed).origin === before || SIMPLE.has(after.type) || isWholeArgument(node, after) ? text : `(${text})`);
		at = before.end;
	};
	const pairs = children(origin).flatMap(([key, value]): [Node, Node][] => (Array.isArray(value) ? value.map((child, i): [Node, Node] => [child, node[key][i]]) : isNode(value) ? [[value, node[key]]] : []));
	const inOrder = pairs.filter(([before]) => isNode(before)).sort(([a], [b]) => a.start - b.start);
	for (const [before, after] of inOrder) {
		// `{ x }` with `x` replaced is `{ x: "..." }`.
		if (origin.shorthand && before === origin.key) continue;
		if (origin.shorthand && before !== after) out += `${code.slice(at, origin.key.end)}: `;
		if (origin.shorthand && before !== after) at = before.start;
		swap(before, after);
	}
	return out + code.slice(at, origin.end);
}

const isWholeArgument = (call: Node, node: Node): boolean => call.type === 'CallExpression' && call.arguments.includes(node) && node.type !== 'SequenceExpression';

/** Expressions that stay one when they are written in the place of a name. */
const SIMPLE = new Set(['Literal', 'Identifier', 'CallExpression', 'MemberExpression', 'TemplateLiteral', 'ArrayExpression', 'ObjectExpression', 'Property', 'SpreadElement', 'TemplateElement']);

/** A const of the song and how many parts read it, themselves or through another const. */
export interface SharedCode {
	name: string;
	parts: number;
}

interface ConstUse extends SharedCode {
	from: number;
	to: number;
}

const constUses = textMemo((code: string): ConstUse[] => {
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		// Half typed code: nothing is shared that a reader could show.
		return [];
	}
	const constants = constantValues(program.body);
	const readBy = (node: Node, found: Set<string>): Set<string> => {
		walk(node, [], (child, parents) => {
			if (child.type !== 'Identifier' || found.has(child.name) || !constants.has(child.name) || !isReference(child, parents.at(-1))) return;
			found.add(child.name);
			readBy(constants.get(child.name), found);
		});
		return found;
	};
	const parts = (program.body as Node[]).filter((s) => s.type === 'LabeledStatement' || s.type === 'ExpressionStatement').map((s) => readBy(s, new Set()));
	return [...constants].map(([name, init]) => ({ name, from: init.start, to: init.end, parts: parts.filter((names) => names.has(name)).length }));
}, { shared: true });

/** The const `name` of the song: where its value is, and how many parts read it. */
export function constNamed(code: string, name: string): (SharedCode & { from: number; to: number }) | undefined {
	return constUses(code).find((use) => use.name === name);
}

/** The const that holds `offset`, for code outside the part that reads it. Undefined inside a part. */
export function sharedAt(code: string, offset: number): SharedCode | undefined {
	const found = constUses(code).find((use) => use.from <= offset && offset < use.to);
	return found && { name: found.name, parts: found.parts };
}
