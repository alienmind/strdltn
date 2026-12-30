// Where a part says when it plays, in the forms other people write (src/shared/runSelector.ts reads the strings):
//
//     n("<0@6 1@6>/4".pickRestart(["0 2 4", "1 3"]))       an array of clips, picked by index
//     $: "<a a b b>".pickRestart({ a: ..., b: ... })        the selector at the head of the part
//     const song = "<0@6 1@6>/4"; n(song.pickRestart([...]))  one selector string shared by parts
//     s("bd*4").mask("<0!3 1 0!12>")                         a mask of 0 and 1 runs
//
// Our own form, `note("<A@4 B@8>".pickRestart(OBJ))`, is read by partClips.ts and stays there. This file finds the
// selector of a part and edits its runs, and nothing else: the clips, the array and the rest of the part stay as the
// author wrote them. A part with no such form gets a mask at its end on its first cut, `.mask("<1@4 0@4 1@8>")`.
import { type AstNode as Node, parseSong } from './ast.ts';
import { type Literal, miniOf } from './callSpine.ts';
import { walk } from './chainWalk.ts';
import { parseSelector, type Selector, type SelectorRun } from './runSelector.ts';

/** The calls that pick a clip by a selector string. */
const PICKS = new Set(['pickRestart', 'pickReset', 'pick', 'inhabit', 'squeeze', 'pickOut']);
/** Mask values that let the part through, and that silence it. */
const ON = new Set(['1', 'x', 't', 'true']);
const OFF = new Set(['0', 'f', 'false']);

export type RunKind = 'array' | 'object' | 'mask';

export interface PartRuns {
	kind: RunKind;
	/** The selector string's text, inside its quotes. */
	selector: Literal;
	parsed: Selector;
	/** The keys a run may hold: indices of the array, keys of the object, or the on and off values of a mask. */
	keys: string[];
	/** For a mask: the value that silences the part and the one that lets it through, as the author writes them. */
	off?: string;
	on?: string;
	/** Parts that pick by the same selector string (a `const` shared by parts): an edit of the runs moves them all. */
	shared: number;
	/** The const that holds the selector, when it is one. */
	constant?: string;
}

/** Top-level `const`/`let`/`var` declarations by name. */
function declarations(program: Node): Map<string, Node> {
	const out = new Map<string, Node>();
	for (const statement of program.body ?? []) {
		if (statement.type !== 'VariableDeclaration') continue;
		for (const d of statement.declarations ?? []) if (d.id?.type === 'Identifier' && d.init) out.set(d.id.name, d.init);
	}
	return out;
}

/** The string a node is, directly or through a top-level const: the selector and the const's name. */
function selectorString(code: string, node: Node | undefined, names: Map<string, Node>): { literal: Literal; constant?: string } | undefined {
	if (node?.type === 'Identifier') {
		const init = names.get(node.name);
		const literal = miniOf(code, init);
		return literal ? { literal, constant: node.name } : undefined;
	}
	const literal = miniOf(code, node);
	return literal ? { literal } : undefined;
}

/** The keys of the clips a pick call picks from: the array's indices or the object's keys. */
function clipKeys(node: Node | undefined, names: Map<string, Node>): { kind: 'array' | 'object'; keys: string[] } | undefined {
	const value = node?.type === 'Identifier' ? names.get(node.name) : node;
	if (value?.type === 'ArrayExpression') return { kind: 'array', keys: value.elements.map((_: Node, i: number) => String(i)) };
	if (value?.type !== 'ObjectExpression') return undefined;
	const keys: string[] = [];
	for (const p of value.properties ?? []) {
		if (p.type !== 'Property' || p.computed) return undefined;
		keys.push(p.key.type === 'Identifier' ? p.key.name : String(p.key.value));
	}
	return { kind: 'object', keys };
}

/** How many pick calls of the song use the selector `constant`. */
function sharedCount(program: Node, constant: string | undefined): number {
	if (!constant) return 1;
	let count = 0;
	walk(program, [], (node: Node) => {
		if (node.type === 'CallExpression' && node.callee?.type === 'MemberExpression' && PICKS.has(node.callee.property?.name) && node.callee.object?.type === 'Identifier' && node.callee.object.name === constant) count++;
	});
	return Math.max(1, count);
}

/** The first pick call of a part whose selector is a run string, in the order of the code. */
function pickForm(code: string, program: Node, expression: Node, names: Map<string, Node>): PartRuns | undefined {
	let found: PartRuns | undefined;
	walk(expression, [], (node: Node) => {
		if (found || node.type !== 'CallExpression' || node.callee?.type !== 'MemberExpression' || node.callee.computed) return;
		if (!PICKS.has(node.callee.property?.name)) return;
		const selector = selectorString(code, node.callee.object, names);
		const parsed = selector && parseSelector(selector.literal.text);
		const clips = clipKeys(node.arguments?.[0], names);
		if (!selector || !parsed || !clips) return;
		const constant = selector.constant;
		found = { kind: clips.kind, selector: selector.literal, parsed, keys: clips.keys, shared: sharedCount(program, constant), ...(constant ? { constant } : {}) };
	});
	return found;
}

/** The last `.mask("<...>")` on the part's own spine whose string is runs of on and off values. */
function maskForm(code: string, expression: Node, names: Map<string, Node>): PartRuns | undefined {
	for (let node = expression; node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression'; node = node.callee.object) {
		if (node.callee.property?.name !== 'mask') continue;
		const selector = selectorString(code, node.arguments?.[0], names);
		const parsed = selector && parseSelector(selector.literal.text);
		if (!selector || !parsed) return undefined;
		const values = parsed.runs.map((r) => r.key ?? '~');
		if (!values.every((v) => ON.has(v) || OFF.has(v) || v === '~')) return undefined;
		const off = values.find((v) => OFF.has(v)) ?? (values.includes('~') ? undefined : '0');
		const on = values.find((v) => ON.has(v)) ?? '1';
		return { kind: 'mask', selector: selector.literal, parsed, keys: [on, ...(off ? [off] : [])], ...(off ? { off } : {}), on, shared: 1, ...(selector.constant ? { constant: selector.constant } : {}) };
	}
	return undefined;
}

/** Where part `expression` (a part's or a stack member's) says when it plays, or undefined when it says it nowhere. */
export function partRuns(code: string, expression: Node): PartRuns | undefined {
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return undefined;
	}
	const names = declarations(program);
	return pickForm(code, program, expression, names) ?? maskForm(code, expression, names);
}

/** Whether a mask run lets the part through. */
export function maskOn(runs: PartRuns, key: string | undefined): boolean {
	return key !== undefined && ON.has(key);
}

/** Every selector of the song that says when parts play, for the song's length when it has no `arrange()`. */
export function songSelectors(code: string): { selector: Selector; at: number; /** Where its string starts, inside the quotes. */ from: number; mask: boolean }[] {
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return [];
	}
	const names = declarations(program);
	const out: ReturnType<typeof songSelectors> = [];
	const seen = new Set<number>();
	walk(program, [], (node: Node, parents: Node[]) => {
		if (node.type !== 'CallExpression' || node.callee?.type !== 'MemberExpression') return;
		// A mask inside a clip (`pickRestart({ A: x.mask("<1 0>") })`) is what the clip plays, not when the part plays.
		if (parents.some((parent) => PICKS.has(parent.callee?.property?.name) && parent.arguments[0]?.start <= node.start && node.end <= parent.arguments[0]?.end)) return;
		const name = node.callee.property?.name;
		const source = PICKS.has(name) ? node.callee.object : name === 'mask' ? node.arguments?.[0] : undefined;
		const found = source && selectorString(code, source, names);
		const parsed = found && parseSelector(found.literal.text);
		if (!found || !parsed || seen.has(found.literal.from)) return;
		if (name === 'mask' && !parsed.runs.every((r: SelectorRun) => r.key === undefined || ON.has(r.key) || OFF.has(r.key))) return;
		if (PICKS.has(name) && !clipKeys(node.arguments?.[0], names)) return;
		seen.add(found.literal.from);
		out.push({ selector: parsed, at: node.start, from: found.literal.from, mask: name === 'mask' });
	});
	return out;
}
