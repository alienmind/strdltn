// The orbit of a chain and the orbits it ducks, read from the song's tree for the Mixer's model (chains.ts).
import type { AstNode as Node } from './ast.ts';
import type { MixerChain } from './chains.ts';
import { walk } from './chainWalk.ts';

/** The root of a spine `a.b().c()`: what the calls hang on. */
export function spineRoot(expression: Node): Node {
	let node = expression;
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression') node = node.callee.object;
	return node;
}

/**
 * `.orbit(n)` and `.duck("...")` of a chain. Only the calls of the chain itself count, the
 * spine `a.b().c().d()`. One inside a function (`.sometimes(x => x.orbit(3))`) makes the
 * value unknown, because it changes from event to event. A chain on a constant,
 * `$bass: bass.gain(.5)` with `const bass = note("c2").o(3)`, plays on the constant's orbit
 * unless it sets one of its own.
 */
export function routing(expression: Node, constants: ReadonlyMap<string, Node>): Pick<MixerChain, 'orbit' | 'orbitSet' | 'ducks' | 'duckUnknown'> {
	const spine = new Set<Node>();
	for (let node = expression; node?.type === 'CallExpression' && node.callee.type === 'MemberExpression'; node = node.callee.object) spine.add(node);
	let orbit: number | undefined;
	let orbitUnknown = false;
	let ducks: number[] | undefined;
	let duckUnknown = false;
	walk(expression, [], (node) => {
		const method = node.type === 'CallExpression' && node.callee.type === 'MemberExpression' ? (node.callee.property.name as string) : undefined;
		if (method === 'orbit' || method === 'o') {
			// The walk meets the last call of the spine first, and the last call is the one that counts.
			const value = spine.has(node) ? integerOf(node.arguments[0]) : undefined;
			if (value === undefined) orbitUnknown = true;
			else orbit ??= value;
		} else if (method === 'duck' || method === 'duckorbit') {
			const list = spine.has(node) ? orbitList(node.arguments[0]) : undefined;
			if (list) ducks = [...new Set([...(ducks ?? []), ...list])];
			else duckUnknown = true;
		}
	});
	if (orbit === undefined && !orbitUnknown) ({ orbit, orbitUnknown } = constantOrbit(expression, constants));
	return { orbit: orbitUnknown ? undefined : (orbit ?? 1), ...(orbit !== undefined && !orbitUnknown ? { orbitSet: true } : {}), ...(ducks ? { ducks } : {}), ...(duckUnknown ? { duckUnknown } : {}) };
}

/** The orbit of the constant a chain starts with, through as many constants as it takes. */
function constantOrbit(expression: Node, constants: ReadonlyMap<string, Node>): { orbit: number | undefined; orbitUnknown: boolean } {
	const root = spineRoot(expression);
	const value = root?.type === 'Identifier' ? constants.get(root.name) : undefined;
	if (!value) return { orbit: undefined, orbitUnknown: false };
	// Without the constant itself: `const a = a.fast(2)` does not play, and it must not hang the reader.
	const rest = new Map([...constants].filter(([name]) => name !== root.name));
	const found = routing(value, rest);
	return { orbit: found.orbitSet ? found.orbit : undefined, orbitUnknown: found.orbit === undefined };
}

/** What each `const` at the top of the song is set to, by name. */
export function constantValues(statements: Node[]): Map<string, Node> {
	const values = new Map<string, Node>();
	for (const statement of statements) {
		if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') continue;
		for (const { id, init } of statement.declarations as Node[]) if (id.type === 'Identifier' && init) values.set(id.name, init);
	}
	return values;
}

/** `2` or `"2"`. */
export function integerOf(node: Node | undefined): number | undefined {
	const value = node?.type === 'Literal' ? node.value : undefined;
	const number = typeof value === 'string' && /^\s*\d+\s*$/.test(value) ? Number(value) : value;
	return typeof number === 'number' && Number.isInteger(number) ? number : undefined;
}

/**
 * `"2:3"`, `"2,3,4"`, `"2 3"` or `2`. A pattern that changes (`"<2 3>"`) is not a list we can draw.
 * We write `"2:3"`, as upstream documents it. `"2,3,4"` is read too, but it is a stack: the
 * chain plays once per orbit, so the demo's kick sounded four times over (measured).
 */
function orbitList(node: Node | undefined): number[] | undefined {
	const value = node?.type === 'Literal' ? node.value : undefined;
	if (typeof value === 'number') return Number.isInteger(value) ? [value] : undefined;
	if (typeof value !== 'string' || !/^[\d\s,:]+$/.test(value)) return undefined;
	const list = value.split(/[\s,:]+/).filter(Boolean).map(Number);
	return list.length ? list : undefined;
}
