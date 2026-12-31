// The names a song uses that nothing answers to: functions, methods and sounds, each with its place. What is known comes
// from the page that runs the song, so nothing here lists Strudel's functions. When in doubt a name counts as known: a
// wrong mark in correct code is worse than a missing one.
//
// To change the behavior, add a case to songWords.test.ts first.
import { type AstNode as Node, parseSong } from './ast.ts';
import { miniOf } from './callSpine.ts';
import { isReference, walk } from './chainWalk.ts';
import { didYouMean } from './nearest.ts';

export interface SoundUse {
	/** `vox` of `vox:2`, or `vibefm1` of `vibefm1:bells`. */
	name: string;
	/** Where the word is in the code, its `:2` included. */
	from: number;
	to: number;
}

export interface KnownWords {
	name(name: string): boolean;
	method(name: string): boolean;
	sound(name: string): boolean;
	names: Iterable<string>;
	methods: Iterable<string>;
	sounds: Iterable<string>;
}

export interface SongProblem {
	from: number;
	to: number;
	message: string;
}

const SOUND_CALLS = new Set(['s', 'sound']);
/** `"<A B>".pickRestart({ A: "bd*4" })`: the words of the string are keys, the sounds are in the object. */
const PICKS = /^(?:pick|inhabit|squeeze)/;

const methodOf = (node: Node): string | undefined => (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed ? node.callee.property.name : undefined);

/** The names bound anywhere in the song: a scope is not looked at. */
function bound(tree: Node): { names: Set<string>; values: Map<string, Node>; keys: Set<string> } {
	const names = new Set<string>();
	const values = new Map<string, Node>();
	const keys = new Set<string>();
	const bind = (pattern: Node): void => {
		if (!pattern) return;
		if (pattern.type === 'Identifier') names.add(pattern.name);
		else walk(pattern, [], (node) => void (node.type === 'Identifier' && names.add(node.name)));
	};
	walk(tree, [], (node) => {
		if (node.type === 'VariableDeclarator') {
			bind(node.id);
			if (node.id.type === 'Identifier' && node.init) values.set(node.id.name, node.init);
		} else if (/Function/.test(node.type)) {
			bind(node.id);
			node.params.forEach(bind);
		} else if (node.type === 'CatchClause') bind(node.param);
		else if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') keys.add(node.left.property.name);
		else if (node.type === 'AssignmentExpression') bind(node.left);
		else if (node.type === 'ClassDeclaration') bind(node.id);
		else if (node.type === 'Property' || node.type === 'MethodDefinition') keys.add(node.key.name ?? String(node.key.value));
	});
	return { names, values, keys };
}

/** The sounds in one mini-notation text. What stands in `( )` is Euclid's, what follows `:` is a number or a variant. */
function wordsIn(text: string, at: number): SoundUse[] {
	const plain = text.replace(/\([^)]*\)/g, (inner) => ' '.repeat(inner.length));
	return [...plain.matchAll(/(?<![\w:.#-])[A-Za-z][\w-]*(?::[\w.-]+)?/g)].map((found) => ({ name: found[0].split(':')[0]!, from: at + found.index, to: at + found.index + found[0].length }));
}

/** The sounds written in `s()`, `sound()` and `"...".s()`, in the order of the code. Throws on code that does not parse. */
export function soundUses(code: string): SoundUse[] {
	const tree = parseSong(code);
	const { values } = bound(tree);
	const uses = new Map<number, SoundUse>();
	const seen = new Set<Node>();
	const read = (node: Node): void => {
		if (!node || seen.has(node)) return;
		seen.add(node);
		const literal = miniOf(code, node) ?? (node.type === 'Literal' && typeof node.value === 'string' ? { from: node.start + 1, text: code.slice(node.start + 1, node.end - 1) } : undefined);
		if (literal) return wordsIn(literal.text, literal.from).forEach((use) => uses.set(use.from, use));
		if (node.type === 'Identifier') return read(values.get(node.name));
		if (node.type === 'ArrayExpression') return node.elements.forEach(read);
		if (node.type === 'ObjectExpression') return node.properties.forEach((property: Node) => read(property.value));
		const method = methodOf(node);
		if (method && PICKS.test(method)) node.arguments.forEach(read);
		else if (method) read(node.callee.object);
	};
	walk(tree, [], (node) => {
		if (node.type !== 'CallExpression') return;
		const method = methodOf(node);
		if (!SOUND_CALLS.has(method ?? node.callee.name)) return;
		if (node.arguments.length) read(node.arguments[0]);
		else if (method) read(node.callee.object);
	});
	return [...uses.values()].sort((a, b) => a.from - b.from);
}

/** The banks the song names, or undefined when one is computed. */
function banks(tree: Node, code: string): string[] | undefined {
	const found: string[] = [];
	let computed = false;
	walk(tree, [], (node) => {
		if (node.type !== 'CallExpression' || (methodOf(node) ?? node.callee.name) !== 'bank') return;
		const literal = miniOf(code, node.arguments[0])?.text ?? node.arguments[0]?.value;
		if (typeof literal === 'string') found.push(...(literal.match(/[A-Za-z][\w-]*/g) ?? []));
		else computed = true;
	});
	return computed ? undefined : found;
}

/** Is this the start of a chain that gives a Pattern for sure? A string is; a name could be anything, as Hydra's are. */
function startsWithString(node: Node): boolean {
	let at = node;
	while (at.type === 'CallExpression' || at.type === 'MemberExpression') at = at.type === 'CallExpression' ? at.callee : at.object;
	return at.type === 'Literal' && typeof at.value === 'string';
}

/** Every unknown name of a song that parses; nothing for one that does not. */
export function unknownWords(code: string, known: KnownWords): SongProblem[] {
	let tree: Node;
	try {
		tree = parseSong(code);
	} catch {
		// The syntax check says so.
		return [];
	}
	const { names, keys } = bound(tree);
	const problems: SongProblem[] = [];
	const say = (node: { start: number; end: number }, message: string) => problems.push({ from: node.start, to: node.end, message });
	const visuals = /\binitHydra\b/.test(code);
	walk(tree, [], (node, parents) => {
		const parent = parents.at(-1);
		if (node.type === 'Identifier' && isReference(node, parent) && !/^(?:Labeled|Break|Continue)|^Meta/.test(parent?.type ?? '')) {
			const { name } = node;
			if (!names.has(name) && !known.name(name)) say(node, `${name} is not a function of Strudel or a name in this song${didYouMean(name, [...names, ...known.names])}`);
		}
		const method = methodOf(node);
		if (!method || known.method(method) || keys.has(method)) return;
		const root = node.callee.object;
		const pattern = startsWithString(root) || (!visuals && root.type === 'CallExpression' && root.callee.type === 'Identifier' && known.method(root.callee.name));
		if (pattern) say(node.callee.property, `.${method}() is not a function of Strudel${didYouMean(method, known.methods)}`);
	});
	const inBanks = banks(tree, code);
	if (inBanks)
		for (const { name, from, to } of soundUses(code)) {
			if (known.sound(name) || inBanks.some((bank) => known.sound(`${bank}_${name}`))) continue;
			problems.push({ from, to, message: `No sound is called ${name}${didYouMean(name, known.sounds)}` });
		}
	return problems.sort((a, b) => a.from - b.from);
}
